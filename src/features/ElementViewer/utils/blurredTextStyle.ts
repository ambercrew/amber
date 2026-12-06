import { CSSProperties } from "react";

const BLURRED_STYLE = {
	filter: "blur(7px)",
	opacity: "0.5",
	userSelect: "none",
	pointerEvents: "none",
	// Kept while shown too, so the blur eases out as well as in.
	transition: "filter 0.15s, opacity 0.15s",
} as const satisfies CSSProperties;

// Clears each blurred property, so it also undoes the blur when assigned to a DOM element's style.
const SHOWN_STYLE: CSSProperties = {
	...Object.fromEntries(Object.keys(BLURRED_STYLE).map(key => [key, ""])),
	transition: BLURRED_STYLE.transition,
};

/** How blurrable text looks, also put on the gutter markers beside it so they blur alike. */
export function textBlurStyle(blurred: boolean): CSSProperties {
	return blurred ? BLURRED_STYLE : SHOWN_STYLE;
}
