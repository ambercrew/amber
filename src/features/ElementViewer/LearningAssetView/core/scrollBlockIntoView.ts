import { safeAreaTopInPx } from "../../../../utils/safeArea";
import { headerSpaceInPx } from "../../utils/headerSpace";
import { contentTopOf, hidesHeaderAt, jumpTo } from "./scrollGeometry";

/** Scrolls the block at `block` (or the last one, if out of range) to the top, returning it; `opening` keeps the header shown above it. */
export function scrollBlockIntoView(
	root: HTMLElement,
	block: number,
	scrollElement: HTMLElement | null,
	opening = false,
): Element | undefined {
	const target =
		root.children[block] ?? root.children[root.children.length - 1];
	if (!target) return undefined;
	scrollElementIntoView(target, scrollElement, opening);
	return target;
}

/** Scrolls `target` to the top as a block landing does; `opening` keeps the header shown above it. */
export function scrollElementIntoView(
	target: Element,
	scrollElement: HTMLElement | null,
	opening = false,
): void {
	if (!scrollElement) {
		target.scrollIntoView({ block: "start" });
		return;
	}
	const flushTop = contentTopOf(target, scrollElement);
	// Past the header's fixed zone, a jump hides the header, so the block goes flush with the top (below the title bar or a phone's status bar).
	const hidesHeader = !opening && hidesHeaderAt(flushTop);
	jumpTo(
		scrollElement,
		hidesHeader
			? flushTop - safeAreaTopInPx()
			: flushTop - headerSpaceInPx(scrollElement),
		hidesHeader,
	);
}
