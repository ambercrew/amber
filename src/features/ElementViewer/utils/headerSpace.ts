import { safeAreaTopInPx } from "../../../utils/safeArea";

/** Height in px the header takes at the top of the main scroll area, status bar or title bar included, shown or not. */
export function headerSpaceInPx(scrollElement: HTMLElement): number {
	return parseFloat(getComputedStyle(scrollElement).scrollPaddingTop) || 0;
}

/** Height in px of what the header covers beyond the status bar or title bar, i.e. what hiding it uncovers. */
export function headerCoverInPx(scrollElement: HTMLElement): number {
	return Math.max(0, headerSpaceInPx(scrollElement) - safeAreaTopInPx());
}
