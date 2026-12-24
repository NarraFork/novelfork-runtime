import { expect, spyOn, test } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { parseHTML } from "linkedom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { modelCatalogApi } from "../../lib/api/model-catalog";
import { ContextWindowField } from "./ContextWindowField";

test("大目录批量返回时更新同一批按钮，不逐行重新挂载 Tooltip", async () => {
	const { window } = parseHTML(
		"<!doctype html><html><head></head><body><main></main></body></html>",
	);
	const media = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
	const globals = {
		window,
		document: window.document,
		HTMLElement: window.HTMLElement,
		Element: window.Element,
		matchMedia: media,
		getComputedStyle: () => ({}),
		requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0),
		cancelAnimationFrame: clearTimeout,
		IS_REACT_ACT_ENVIRONMENT: true,
	};
	const original = Object.getOwnPropertyDescriptors(globalThis);
	Object.assign(globalThis, globals);
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const models = Array.from({ length: 140 }, (_, i) => `nug:chat-${i}`);
	const container = window.document.querySelector("main");
	if (!container) throw new Error("缺少测试挂载节点");
	const root = createRoot(container);
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const request = spyOn(modelCatalogApi, "describe").mockImplementation(async (ids) => {
		await gate;
		return {
			models: ids.map((model) => ({
				model,
				effective: { contextWindow: { value: 128000, origin: "catalog" } },
			})),
		} as Awaited<ReturnType<typeof modelCatalogApi.describe>>;
	});
	try {
		await act(async () =>
			root.render(
				<QueryClientProvider client={client}>
					<MantineProvider env="test">
						{models.map((model) => (
							<ContextWindowField key={model} modelValue={model} />
						))}
					</MantineProvider>
				</QueryClientProvider>,
			),
		);
		const before = Array.from(container.querySelectorAll("button"));
		expect(before.length).toBe(models.length);
		expect(before.every((button) => button.disabled)).toBe(true);
		release();
		for (let i = 0; i < 40 && before.some((button) => button.disabled); i++) {
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 5));
			});
		}
		const after = Array.from(container.querySelectorAll("button"));
		expect(after.length).toBe(models.length);
		expect(
			after.every(
				(button, index) =>
					button === before[index] && !button.disabled && button.textContent === "128k",
			),
		).toBe(true);
	} finally {
		release();
		await act(async () => root.unmount());
		client.clear();
		request.mockRestore();
		for (const key of Object.keys(globals)) {
			if (original[key]) Object.defineProperty(globalThis, key, original[key]);
			else Reflect.deleteProperty(globalThis, key);
		}
	}
});
