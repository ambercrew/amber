/** A selection menu's height with its pieces' list open: the room its side is picked by, so it doesn't change sides as pieces are added. */
const FULL_MENU_HEIGHT_IN_REM = 22;

export function fullMenuHeightInPx() {
	const rootFontSize = parseFloat(
		getComputedStyle(document.documentElement).fontSize,
	);
	return FULL_MENU_HEIGHT_IN_REM * (rootFontSize || 16);
}

/** Whether a menu goes above its anchor: on its preferred side if the whole menu fits there, else the roomier one. */
export function goesAbove(
	prefersAbove: boolean,
	room: { above: number; below: number },
): boolean {
	const preferred = prefersAbove ? room.above : room.below;
	if (preferred >= fullMenuHeightInPx()) return prefersAbove;
	return room.above === room.below ? prefersAbove : room.above > room.below;
}
