import { CSSProperties } from "react";
import { isMobile } from "./tauriUtils";

/** Height of what always covers the top: the status bar or notch on mobile, the title bar on desktop. Set in `theme.ts`. */
export const SAFE_AREA_TOP = "var(--safe-area-top)";

/** Height of the gesture bar / home indicator that mobile webviews draw above. */
export const SAFE_AREA_BOTTOM = "env(safe-area-inset-bottom)";

/** Padding that clears the status bar or title bar for anything drawn at the very top of the screen. */
export const SAFE_AREA_TOP_STYLE: CSSProperties = {
	paddingTop: SAFE_AREA_TOP,
};

/** At least `offset` from the screen's edge, and always clear of {@link SAFE_AREA_TOP}, for a modal that isn't full screen. */
export function offsetClearOfSafeArea(offset: string): string {
	return `max(${offset}, calc(${SAFE_AREA_TOP} + var(--mantine-spacing-xs)))`;
}

/**
 * Padding that clears the gesture bar for anything drawn at the very bottom of
 * a mobile screen. Undefined on desktop.
 */
export function safeAreaBottomStyle(): CSSProperties | undefined {
	return isMobile() ? { paddingBottom: SAFE_AREA_BOTTOM } : undefined;
}

/** Padding that clears both, for anything spanning the full height of the screen. */
export function safeAreaVerticalStyle(): CSSProperties {
	return { ...SAFE_AREA_TOP_STYLE, ...safeAreaBottomStyle() };
}

const SAFE_AREA_TOP_PROBE_ID = "safe-area-top-probe";

/** {@link SAFE_AREA_TOP} in px, for scroll math that can't use CSS. */
export function safeAreaTopInPx(): number {
	// Kept in the document, so it's created once and measured on each call.
	let probe = document.getElementById(SAFE_AREA_TOP_PROBE_ID);
	if (!probe) {
		probe = document.createElement("div");
		probe.id = SAFE_AREA_TOP_PROBE_ID;
		Object.assign(probe.style, {
			position: "fixed",
			visibility: "hidden",
			pointerEvents: "none",
			height: SAFE_AREA_TOP,
		});
		document.body.appendChild(probe);
	}
	return probe.offsetHeight;
}
