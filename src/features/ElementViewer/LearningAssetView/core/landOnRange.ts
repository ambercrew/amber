import { SPOT_LANDING_FRACTION } from "../../../../config/layout";
import { contentTopOf, hidesHeaderAt, jumpTo } from "./scrollGeometry";

/** Jumps to where `range` starts, rather than to the block or split around it, which can be far taller than the view. */
export function landOnRange(range: Range, scrollElement: HTMLElement) {
	const top =
		contentTopOf(range, scrollElement) -
		scrollElement.clientHeight * SPOT_LANDING_FRACTION;
	jumpTo(scrollElement, top, hidesHeaderAt(top));
}
