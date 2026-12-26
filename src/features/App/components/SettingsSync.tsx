import { useEffect } from "react";
import {
	DEFAULT_THEME,
	useComputedColorScheme,
	useMantineColorScheme,
} from "@mantine/core";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { AppDispatch } from "../../../stores/store";
import { selectSettings } from "../../../stores/settings/settingsSelectors";
import SettingsDto, { Theme } from "../../../api/settings/dto/settingsDto";
import { syncBeforeClose } from "../../../stores/sync/syncActions";
import { defaultCloseRequestedEventManager } from "../../../managers/closeRequestedEventManager";
import { placeMacOSWindowButtons } from "../../../api/systemChrome/api/systemChromeApi";
import {
	tryGetCurrentWebView,
	isMacOS,
	isMobile,
} from "../../../utils/tauriUtils";
import { applyFontVariable } from "../utils/fontCssUtils";
import { applySystemChrome, syncThemeColorMeta } from "../utils/systemChrome";

const SETTINGS_CLOSE_REQUESTED_HANDLER_NAME = "Settings handler";

const THEME_TO_COLOR_SCHEME: Record<
	Theme,
	ReturnType<typeof useMantineColorScheme>["colorScheme"]
> = {
	Light: "light",
	Dark: "dark",
	FollowSystem: "auto",
};

/**
 * Applies the settings to the environment (OS chrome, zoom, fonts, body classes) and re-registers the
 * sync-on-close handler; the color scheme is applied separately.
 */
async function applySettings(settings: SettingsDto, dispatch: AppDispatch) {
	applyFontVariable(
		"--mantine-font-family",
		settings.font,
		DEFAULT_THEME.fontFamily,
	);
	applyFontVariable(
		"--mantine-font-family-headings",
		settings.fontHeadings,
		DEFAULT_THEME.headings.fontFamily,
	);
	applyFontVariable(
		"--mantine-font-family-monospace",
		settings.fontMonospace,
		DEFAULT_THEME.fontFamilyMonospace,
	);

	await applySystemChrome(settings);

	if (isMobile()) {
		document.body.classList.add("mobile");
	} else {
		document.body.classList.remove("mobile");
	}

	const zoom = settings.zoomPercentage / 100;
	await tryGetCurrentWebView()?.setZoom(zoom);
	if (isMacOS()) await placeMacOSWindowButtons(zoom);

	// Adding the event to the close manager is done here,
	// however sync on start is done on app start.
	defaultCloseRequestedEventManager.removeHandler(
		SETTINGS_CLOSE_REQUESTED_HANDLER_NAME,
	);
	defaultCloseRequestedEventManager.addHandler(
		SETTINGS_CLOSE_REQUESTED_HANDLER_NAME,
		{
			// Waits for a background sync even with auto sync off, so closing never cuts one short.
			cb: () => dispatch(syncBeforeClose(settings.autoSync)),
			// Must be executed after everything.
			priority: 9999,
		},
	);
}

/**
 * Applies the settings whenever `loadSettings` changes them in the store, keeping
 * applying apart from the load and save thunks.
 */
function SettingsSync() {
	const settings = useAppSelector(selectSettings);
	const dispatch = useAppDispatch();
	// Keeps transitions running, so controls (e.g. the theme picker) still animate as the scheme changes.
	const { colorScheme, setColorScheme } = useMantineColorScheme({
		keepTransitions: true,
	});
	const computedColorScheme = useComputedColorScheme("light");
	const theme = settings?.theme;

	useEffect(() => {
		if (!settings) return;
		void applySettings(settings, dispatch);
	}, [settings, dispatch]);

	// Mantine components and `light-dark()` resolve off `data-mantine-color-scheme`, so the theme flows in here.
	useEffect(() => {
		if (!theme) return;
		const scheme = THEME_TO_COLOR_SCHEME[theme];
		if (scheme !== colorScheme) setColorScheme(scheme);
	}, [theme, colorScheme, setColorScheme]);

	useEffect(() => {
		document.body.classList.toggle("dark", computedColorScheme === "dark");
		const frame = requestAnimationFrame(syncThemeColorMeta);
		return () => cancelAnimationFrame(frame);
	}, [computedColorScheme]);

	return null;
}

export default SettingsSync;
