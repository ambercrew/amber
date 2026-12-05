import { CSSProperties } from "react";

/** How blurred text looks, also put on the gutter markers beside it so they blur alike. */
export const BLURRED_TEXT_STYLE = {
	filter: "blur(7px)",
	opacity: "0.5",
	userSelect: "none",
	pointerEvents: "none",
	transition: "filter 0.25s, opacity 0.25s",
} as const satisfies CSSProperties;
