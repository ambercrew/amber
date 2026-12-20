import { CSSProperties, ReactNode } from "react";
import {
	MissedIcon,
	PartlyRecalledIcon,
	RecalledIcon,
} from "../../../../../config/icons";
import { RecallRowTone } from "./recallTones";

interface RecallToneStyle {
	color: string;
	/** The shade solid marks (gutter badges, quote bars) use in both schemes: at least 3:1 on the card in each. */
	accent: string;
	/** Its glyph at `size`, a CSS length (e.g. a share of the icon or badge around it). */
	icon: (size: string) => ReactNode;
}

/** A glyph's share of the `ThemeIcon` around it, so it scales with the icon's Mantine size. */
export const THEME_ICON_GLYPH_SIZE = "65%";

/** Each tone's color and icon, shared by feedback rows and gutter markers. */
export const RECALL_TONE_STYLES: Record<RecallRowTone, RecallToneStyle> = {
	right: {
		color: "blue",
		accent: "blue.7",
		icon: size => <RecalledIcon size={size} weight="bold" />,
	},
	missed: {
		color: "orange",
		accent: "orange.7",
		icon: size => <PartlyRecalledIcon size={size} weight="bold" />,
	},
	wrong: {
		color: "red",
		accent: "red.5",
		icon: size => <MissedIcon size={size} weight="bold" />,
	},
};

/** A Mantine color like `orange.7` as a CSS variable, for styles that take no Mantine color. */
export function accentVar(accent: string): string {
	return `var(--mantine-color-${accent.replace(".", "-")})`;
}

/** A tint stronger than Mantine's light variant, whose circle barely shows on the card. */
export function toneIconTint(color: string): CSSProperties {
	return {
		background: `color-mix(in srgb, var(--mantine-color-${color}-filled) 25%, transparent)`,
	};
}

/** Recall's own icons and gutter markers: the primary color, tinted stronger than the tones so the circle shows. */
export const RECALL_COLOR = "amber";
export const RECALL_ICON_TINT: CSSProperties = {
	background: `color-mix(in srgb, var(--mantine-color-${RECALL_COLOR}-6) 35%, transparent)`,
};

/** The compact gutter tab's one color: a gap to revisit, clear of the read point's filled amber and the marks' colors. */
export const RECALL_COMPACT_MARKER_COLOR = RECALL_TONE_STYLES.missed.accent;
