import type { AddProviderType } from "@shared/sourcing/presets";
import { extractPrimaryDomainLabel } from "../../lib/url";
import {
	type AddProviderDraft,
	customProviderFromDraft,
	isValidProviderDraft,
	nugProviderFromDraft,
	sanitizeProviderPrefix,
} from "./provider-add-draft";
import { type ProvidersState, providersStateFromSettings } from "./providers-reducer";

export interface ProviderCreateDependencies {
	getSettings(): Promise<Record<string, unknown>>;
	updateSettings(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
	refreshModels(id: string, protocol: AddProviderType): Promise<unknown>;
	onSaved(settings: Record<string, unknown>): void;
	onRefreshed(settings: Record<string, unknown>): void;
	/** 嵌入宿主选择启用：首次添加时用新服务商的对话模型补全空白默认值。 */
	onInitialModel?: (model: string | null) => void;
	messages: {
		invalidDraft: string;
		prefixConflict: (prefix: string) => string;
		unconfirmedSave: string;
	};
}

function savedProvider(settings: Record<string, unknown>, id: string) {
	const state = providersStateFromSettings(settings);
	const custom = state.customApiProviders.find((provider) => provider.id === id);
	if (custom) return { providerId: custom.id, protocol: custom.protocol };
	const nug = state.nugProviders.find((provider) => provider.id === id);
	return nug ? { providerId: nug.id, protocol: "nug" as const } : undefined;
}

type ProviderArrayField = "customApiProviders" | "nugProviders";

function persistedRecords(
	latest: Record<string, unknown>,
	server: ProvidersState,
	field: ProviderArrayField,
): Record<string, unknown>[] {
	// Raw modern records retain masked credentials and fields unknown to the UI.
	const raw = latest[field];
	if (Array.isArray(raw) && (field === "nugProviders" || raw.length > 0)) {
		return raw as Record<string, unknown>[];
	}
	// An empty/missing unified array may still represent legacy providers.
	const legacyById = new Map<unknown, Record<string, unknown>>();
	if (field === "customApiProviders") {
		for (const legacyField of ["openaiProviders", "anthropicProviders", "geminiProviders"]) {
			const legacy = latest[legacyField];
			if (!Array.isArray(legacy)) continue;
			for (const provider of legacy as Record<string, unknown>[]) {
				legacyById.set(provider.id, { ...legacyById.get(provider.id), ...provider });
			}
		}
	}
	return server[field].map((provider) => ({ ...legacyById.get(provider.id), ...provider }));
}

let pendingSave: Promise<unknown> = Promise.resolve();

function serializeSave<T>(save: () => Promise<T>): Promise<T> {
	const result = pendingSave.then(save, save);
	pendingSave = result.then(
		() => undefined,
		() => undefined,
	);
	return result;
}

async function saveProvider(
	id: string,
	draft: AddProviderDraft,
	local: ProvidersState,
	deps: ProviderCreateDependencies,
) {
	if (!isValidProviderDraft(draft)) throw new Error(deps.messages.invalidDraft);
	const latest = await deps.getSettings();
	const server = providersStateFromSettings(latest);
	const usedPrefixes = new Set([
		"codex",
		...[
			...server.customApiProviders,
			...server.nugProviders,
			...local.customApiProviders,
			...local.nugProviders,
		]
			.filter((provider) => provider.id !== id)
			.map((provider) => sanitizeProviderPrefix(provider.prefix).trim()),
	]);
	let prefix = sanitizeProviderPrefix(draft.prefix).trim();
	if (prefix && usedPrefixes.has(prefix)) {
		throw new Error(deps.messages.prefixConflict(prefix));
	}
	if (!prefix) {
		const seed =
			extractPrimaryDomainLabel(draft.baseUrl) ||
			sanitizeProviderPrefix(draft.name)
				.trim()
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-+|-+$/g, "") ||
			"provider";
		prefix = seed;
		for (let suffix = 2; usedPrefixes.has(prefix); suffix++) prefix = `${seed}-${suffix}`;
	}
	const prepared = { ...draft, prefix };
	const field = draft.protocol === "nug" ? "nugProviders" : "customApiProviders";
	const created =
		prepared.protocol === "nug"
			? nugProviderFromDraft(id, prepared)
			: customProviderFromDraft(id, { ...prepared, protocol: prepared.protocol });
	const records = persistedRecords(latest, server, field);
	const existing = records.find((provider) => provider.id === id);
	const replacement = { ...existing, ...created };
	const providers = records.some((provider) => provider.id === id)
		? records.map((provider) => (provider.id === id ? replacement : { ...provider }))
		: [...records.map((provider) => ({ ...provider })), replacement];
	const payload: Record<string, unknown> = { [field]: providers };
	const otherField = field === "nugProviders" ? "customApiProviders" : "nugProviders";
	const otherRecords = persistedRecords(latest, server, otherField);
	// A retry can switch families after a lost response. This is the sole two-array
	// PATCH exception: atomically move this creation intent, preserving every other ID.
	if (otherRecords.some((provider) => provider.id === id)) {
		payload[otherField] = otherRecords
			.filter((provider) => provider.id !== id)
			.map((provider) => ({ ...provider }));
	}
	let confirmed = await deps.updateSettings(payload);
	let saved = savedProvider(confirmed, id);
	if (!saved) {
		confirmed = await deps.getSettings();
		saved = savedProvider(confirmed, id);
	}
	if (!saved) throw new Error(deps.messages.unconfirmedSave);
	deps.onSaved(confirmed);
	return saved;
}

// 与 useAllModels 一致，使用已保存的前缀和按服务商分组的目录，不能取其他服务商的第一项。
function firstChatModel(settings: Record<string, unknown>, id: string): string | undefined {
	const state = providersStateFromSettings(settings);
	const custom = state.customApiProviders.find((p) => p.id === id);
	const provider = custom ?? state.nugProviders.find((p) => p.id === id);
	if (!provider?.prefix || provider.disabled || state.disabledProviders.has(provider.prefix))
		return;
	const family = !custom
		? "nug"
		: custom.protocol === "anthropic-messages"
			? "anthropic"
			: custom.protocol === "gemini-compatible"
				? "gemini"
				: "openai";
	const groups = settings[`${family}ModelsGrouped`];
	if (!Array.isArray(groups)) return;
	const models = groups.find((group) => group?.providerId === id)?.models;
	if (!Array.isArray(models)) return;
	for (const model of models) {
		if (!model?.id || typeof model.id !== "string" || !model.id.trim()) continue;
		if (model.available === false || model.disabled || model.supportsChat === false) continue;
		const value = `${provider.prefix}:${model.id}`;
		if (state.hiddenModels.has(value)) continue;
		// 兼容接口通常只有 id，没有能力标记。排除常见的非对话端点。
		const nonChat =
			/(?:^|[\W_])(?:embed(?:ding)?s?|rerank(?:er)?|image|imagen|dall-e|video|veo|sora|tts|asr|whisper|transcribe|moderation|audio|realtime|bge)(?:[\W_]|$)/i;
		if (
			model.supportsChat !== true &&
			(nonChat.test(model.type) || nonChat.test(model.model ?? model.id))
		)
			continue;
		return value;
	}
}

/** Save only the new provider against persisted settings, then refresh its confirmed identity. */
export async function createProviderAndRefresh(
	id: string,
	draft: AddProviderDraft,
	local: ProvidersState,
	deps: ProviderCreateDependencies,
): Promise<{ providerId: string; refreshError?: unknown }> {
	// Serialize read/merge/save only; slow model refreshes must not hold the save queue.
	const saved = await serializeSave(() => saveProvider(id, draft, local, deps));
	try {
		await deps.refreshModels(saved.providerId, saved.protocol);
		// 批量导入可能并发完成，串行复读最新设置再补选，不能覆盖先完成的选项。
		await serializeSave(async () => {
			let settings = await deps.getSettings();
			const agent = settings.agent as { defaultModel?: string } | undefined;
			if (deps.onInitialModel && !agent?.defaultModel?.trim()) {
				const model = firstChatModel(settings, saved.providerId);
				let selected = false;
				if (model) {
					try {
						settings = await deps.updateSettings({
							agent: { defaultModel: model, summaryModel: model },
						});
						const updated = settings.agent as
							| { defaultModel?: string; summaryModel?: string }
							| undefined;
						selected = updated?.defaultModel === model && updated.summaryModel === model;
					} catch {
						// 服务商已保存，选模失败应提醒手动选择，而不是要求重新添加。
					}
				}
				deps.onInitialModel(selected && model ? model : null);
			}
			deps.onRefreshed(settings);
		});
		return { providerId: saved.providerId };
	} catch (refreshError) {
		return { providerId: saved.providerId, refreshError };
	}
}
