import type { Land } from "./useSplitNavigator";
import { headerCoverInPx } from "../../utils/headerSpace";
import { contentTopOf, jumpTo } from "./scrollGeometry";
import { ViewPosition } from "../../../../types/elements/viewPosition";

/** The opening landing that puts `scrollTop` back where `anchors.topVisible()` found it, with the header shown, clear of what was being read. */
export function landOnViewPosition({
	block,
	offset,
	headerHidden,
}: ViewPosition): Land {
	return (root, scrollElement) => {
		const target =
			root.children[block] ?? root.children[root.children.length - 1];
		if (!target || !scrollElement) return;
		const top = contentTopOf(target, scrollElement) + offset;
		const cover = headerHidden ? headerCoverInPx(scrollElement) : 0;
		jumpTo(scrollElement, top - cover, false);
		return target;
	};
}
