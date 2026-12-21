import { MobileNavButton } from "@frontend/components/nav/MobileNavButton";
import {
	Affix,
	Alert,
	Box,
	Button,
	Group,
	NavLink,
	ScrollArea,
	Text,
	Transition,
} from "@mantine/core";
import { IconArrowLeft, IconShieldLock, IconWand } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { SetupWizard } from "../components/settings/SetupWizard";
import { useCurrentUser } from "../hooks/useAuth";
import { InstanceSettingsProvider, useInstanceSettings } from "../hooks/useInstanceSettings";
import {
	useSettingsFeatureCapability,
	useSettingsValidationCapability,
} from "../hooks/usePlatform";
import { useUserPreferences } from "../hooks/useUserPreferences";
import { APP_VIEWPORT_BOTTOM, SAFE_AREA_INSET_BOTTOM } from "../lib/safe-area";
import {
	SETTINGS_HOST_PAGE_PREFIX,
	type SettingsHostPage,
	settingsHostPagePath,
	showEmbeddedWizard,
	useSettingsHostExtension,
	visibleSettingsHostGroups,
} from "../lib/settings-host-extension";
import {
	getSettingsNavGroups,
	getVisibleSettingsNavItems,
	isAdminPath,
	type SettingsNavItem,
} from "../lib/settings-nav";

export const Route = createFileRoute("/settings")({
	component: SettingsLayout,
});

/** Viewport minus the header offset and Main's own vertical gutters. */
// Under WCO the shell's title-bar strip sticks over Main's top edge (styles/wco.css): the
// sidebar sticks below it and is that much shorter (the variable is unset outside WCO).
const SETTINGS_SIDEBAR_HEIGHT = `calc(${APP_VIEWPORT_BOTTOM} - 92px - var(--nf-wco-strip-height, 0px))`;

function SettingsLayout() {
	const { data: user } = useCurrentUser();
	const { t } = useTranslation("settings");
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const instanceSettings = useInstanceSettings();
	const { isDirty, isSaving, save, highlight } = instanceSettings;
	const settingsValidation = useSettingsValidationCapability();
	const settingsFeatureCapability = useSettingsFeatureCapability();
	const isAdmin = user?.role === "admin";
	const queryClient = useQueryClient();
	const { data: prefs } = useUserPreferences();
	const settingsHostExtension = useSettingsHostExtension();
	// 嵌入的设置页没有应用外壳，外壳里的向导守卫不会生效：这里只给嵌入模式挂向导。
	// 独立版由 AuthenticatedAppLayout 放在导航栏里，在这里再挂一份会同时出现两个。
	// 正文必须保留，否则「前往供应商设置」会被向导整页顶掉，供应商永远配不上。
	const [wizardDismissed, setWizardDismissed] = useState(false);
	const [wizardReopened, setWizardReopened] = useState(false);
	const wizardPending = showEmbeddedWizard(
		settingsHostExtension,
		isAdmin,
		wizardReopened,
		prefs?.setupWizardCompleted === false && !wizardDismissed,
	);
	// 嵌入版没有 AuthenticatedAppLayout 的监听器，侧栏和移动端「重新打开设置向导」
	// 发出的 open-wizard 事件得在这里接住；独立版仍由导航栏那份处理。
	useEffect(() => {
		if (settingsHostExtension === null) return;
		const handleOpenWizard = () => {
			setWizardDismissed(false);
			setWizardReopened(true);
		};
		window.addEventListener("narrafork:open-wizard", handleOpenWizard);
		return () => window.removeEventListener("narrafork:open-wizard", handleOpenWizard);
	}, [settingsHostExtension]);
	// 移动端没有侧栏可放向导，仍在供应商页放行正文，让向导能走完这一步。
	const mobileWizardPending = wizardPending && !/^\/settings\/providers(?:\/|$)/.test(pathname);
	const dismissWizard = () => {
		setWizardReopened(false);
		setWizardDismissed(true);
	};
	const renderSetupWizard = () => (
		<Box h="100%" style={{ display: "flex", flexDirection: "column" }}>
			<Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={dismissWizard}>
				{t("close")} · {t("wizardTitle")}
			</Button>
			<Box style={{ flex: 1, minHeight: 0 }}>
				<SetupWizard
					onClose={() => {
						dismissWizard();
						void queryClient.invalidateQueries({ queryKey: ["user-preferences"] });
					}}
				/>
			</Box>
		</Box>
	);
	const openSetupWizard = () => {
		window.dispatchEvent(new CustomEvent("narrafork:open-wizard"));
	};

	// Shared with the mobile picker (`routes/settings/index.tsx`) so a new page
	// cannot appear on one surface and silently miss the other.
	const { personal, enhancements, instance } = getSettingsNavGroups();
	const allVisibleItems = getVisibleSettingsNavItems(isAdmin);
	// Product-host groups (fork layer): rendered in the same sidebar, see settings-host-extension.
	const hostGroups = visibleSettingsHostGroups(settingsHostExtension, isAdmin);

	// Find current page label for mobile back header
	const currentItem = allVisibleItems.find((item) => pathname === item.to);
	const currentHostPage = pathname.startsWith(SETTINGS_HOST_PAGE_PREFIX)
		? hostGroups
				.flatMap((group) => group.pages)
				.find((page) => pathname === settingsHostPagePath(page.id))
		: undefined;
	const currentLabel = currentItem ? t(currentItem.labelKey) : currentHostPage?.label;

	// Redirect non-admin users away from admin-only settings pages
	if (user && !isAdmin && isAdminPath(pathname)) {
		return <Navigate to="/settings/profile" replace />;
	}

	const renderNavItem = (item: SettingsNavItem) => (
		<NavLink
			key={item.to}
			component={Link}
			to={item.to}
			label={t(item.labelKey)}
			leftSection={<item.Icon size={18} />}
			active={pathname === item.to || pathname.startsWith(`${item.to}/`)}
			variant="light"
		/>
	);

	const renderHostNavItem = (page: SettingsHostPage) => {
		const to = settingsHostPagePath(page.id);
		return (
			<NavLink
				key={to}
				component={Link}
				to={to}
				label={page.label}
				leftSection={<page.Icon size={18} />}
				active={pathname === to}
				variant="light"
			/>
		);
	};

	return (
		<InstanceSettingsProvider value={instanceSettings}>
			<Group
				align="flex-start"
				wrap="nowrap"
				gap={0}
				style={{ minHeight: `calc(${APP_VIEWPORT_BOTTOM} - 120px)` }}
			>
				{/* Desktop: left sidebar navigation. */}
				<Box
					component="nav"
					data-settings-desktop-sidebar
					w={wizardPending ? 420 : 220}
					miw={wizardPending ? 420 : 220}
					style={{
						borderRight: "1px solid var(--mantine-color-default-border)",
						position: "sticky",
						// AppShell.Main owns the 60px header + md gutter as scroll-container padding.
						// A sticky inset is measured from that padded edge, so any value beyond the WCO
						// title-bar strip's height would add the same header offset again once Main
						// becomes scrollable; under WCO the nav sticks just below that strip.
						top: "var(--nf-wco-strip-height, 0px)",
						maxHeight: SETTINGS_SIDEBAR_HEIGHT,
					}}
					visibleFrom="sm"
				>
					{wizardPending ? (
						<Box h={SETTINGS_SIDEBAR_HEIGHT}>{renderSetupWizard()}</Box>
					) : (
						<ScrollArea h={SETTINGS_SIDEBAR_HEIGHT} pr="xs">
							<Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pt="sm" pb={4}>
								{t("personalGroup")}
							</Text>
							{personal.map(renderNavItem)}

							<Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pt="md" pb={4}>
								{t("enhancementsGroup")}
							</Text>
							{enhancements.map(renderNavItem)}

							{hostGroups.map((group) => (
								<Box key={group.id} data-settings-host-group={group.id}>
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pt="md" pb={4}>
										{group.label}
									</Text>
									{group.pages.map(renderHostNavItem)}
								</Box>
							))}

							{isAdmin && (
								<>
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pt="md" pb={4}>
										{t("instanceGroup")}
									</Text>
									{instance.map(renderNavItem)}
									<NavLink
										label={t("wizardReopen")}
										leftSection={<IconWand size={18} />}
										onClick={openSetupWizard}
										variant="subtle"
										mt="md"
									/>
								</>
							)}
							{!isAdmin && (
								<>
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pt="md" pb={4}>
										{t("instanceGroup")}
									</Text>
									<Alert
										color="gray"
										variant="light"
										icon={<IconShieldLock size={18} />}
										title={t("instanceAdminOnlyTitle")}
										mx="sm"
										mt={4}
									>
										<Text size="xs">{t("instanceAdminOnlyHint")}</Text>
									</Alert>
								</>
							)}
						</ScrollArea>
					)}
				</Box>

				{/* Mobile: no sidebar to host the wizard, so it takes the content column. */}
				{mobileWizardPending && (
					<Box hiddenFrom="sm" h={SETTINGS_SIDEBAR_HEIGHT} style={{ flex: 1, minWidth: 0 }}>
						{renderSetupWizard()}
					</Box>
				)}

				{/* Main content column */}
				<Box visibleFrom={mobileWizardPending ? "sm" : undefined} style={{ flex: 1, minWidth: 0 }}>
					{/* Mobile: title row with the drawer button; sub-pages add a back link. */}
					<Group
						hiddenFrom="sm"
						px="xs"
						py={8}
						gap="xs"
						wrap="nowrap"
						style={{
							borderBottom: "1px solid var(--mantine-color-default-border)",
						}}
					>
						<MobileNavButton />
						{currentLabel ? (
							<Link
								to="/settings"
								style={{
									display: "flex",
									alignItems: "center",
									gap: 6,
									textDecoration: "none",
									color: "inherit",
								}}
							>
								<IconArrowLeft size={18} />
								<Text size="sm" fw={500}>
									{currentLabel}
								</Text>
							</Link>
						) : (
							<Text size="sm" fw={500}>
								{t("title")}
							</Text>
						)}
					</Group>

					<Box p="md" pb={80}>
						{settingsValidation.looseValidation && (
							<Alert
								color="yellow"
								variant="light"
								mb="md"
								title={t("settingsLooseValidationWarning")}
							>
								{settingsValidation.reason ?? t("settingsLooseValidationWarningDesc")}
							</Alert>
						)}
						{!settingsFeatureCapability.patchSupported && (
							<Alert
								color="yellow"
								variant="light"
								mb="md"
								title={t("settingsPatchUnsupportedWarning")}
							>
								{t("settingsPatchUnsupportedWarningDesc")}
							</Alert>
						)}
						<Outlet />
					</Box>
				</Box>

				{/* Floating save button for instance settings (hidden on providers page which has its own) */}
				<Affix position={{ bottom: `calc(24px + ${SAFE_AREA_INSET_BOTTOM})`, right: 24 }}>
					<Transition transition="slide-up" mounted={isDirty && pathname !== "/settings/providers"}>
						{(styles) => (
							<Button
								onClick={save}
								loading={isSaving}
								disabled={!settingsFeatureCapability.patchSupported}
								title={
									!settingsFeatureCapability.patchSupported
										? t("settingsPatchUnsupportedWarningDesc")
										: undefined
								}
								size="md"
								style={{
									...styles,
									boxShadow: "0 4px 14px rgba(0, 0, 0, 0.25)",
									animation: highlight ? "settingsPulse 1.5s ease" : undefined,
								}}
							>
								{t("unsavedSave")}
							</Button>
						)}
					</Transition>
				</Affix>

				<style>{`
				@keyframes settingsPulse {
					0% { box-shadow: 0 0 0 0 var(--mantine-color-indigo-5); }
					40% { box-shadow: 0 0 0 10px transparent; }
					100% { box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25); }
				}
			`}</style>
			</Group>
		</InstanceSettingsProvider>
	);
}
