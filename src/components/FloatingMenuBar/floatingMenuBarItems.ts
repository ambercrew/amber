import type { CSSProperties } from "react";
import type {
	FloatingMenuBarButton,
	FloatingMenuBarDivider,
	FloatingMenuBarItem,
	FloatingMenuBarSection,
} from "./FloatingMenuBar";

export function isFloatingMenuBarDivider(
	item: FloatingMenuBarItem,
): item is FloatingMenuBarDivider {
	return "divider" in item && !!item.divider;
}

export function isFloatingMenuBarButton(
	item: FloatingMenuBarItem,
): item is FloatingMenuBarButton {
	return !isFloatingMenuBarDivider(item) && !isFloatingMenuBarSection(item);
}

export function isFloatingMenuBarSection(
	item: FloatingMenuBarItem,
): item is FloatingMenuBarSection {
	return "section" in item;
}

/** Half of Mantine's smallest spacing, for the tight gaps inside a menu or between paired buttons. */
export const COMPACT_SPACING = "calc(var(--mantine-spacing-xs) / 2)";

/** The height left for a menu where it's placed, set by `useFloatingMenuPosition`; unset, it's unlimited. */
export const FLOATING_MENU_AVAILABLE_HEIGHT_VAR =
	"--floating-menu-available-height";

/** The least height a menu shrinks to beside its selection, the view allowing: its buttons and a piece or two. */
export const MIN_MENU_HEIGHT = "16rem";

/** For a menu placed without `useFloatingMenuPosition`: about half the view, so it fits on one side of its selection. */
export const UNPLACED_MENU_STYLE = {
	[FLOATING_MENU_AVAILABLE_HEIGHT_VAR]: `min(100dvh - 1rem, max(${MIN_MENU_HEIGHT}, 50dvh - 2rem))`,
} as CSSProperties;

/** Marks a menu, for its sections to find its buttons. */
export const FLOATING_MENU_ATTRIBUTE = "data-floating-menu";

/** A selection menu's width in the `rows` layout, the same on every screen: it fits a 375 px phone. */
export const SELECTION_MENU_WIDTH = "20.5rem";
