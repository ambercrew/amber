import { $isRootNode, type RangeSelection } from "lexical";

/** Index, among the root's children, of the block the selection ends in, whichever way it was dragged. */
export function $selectionEndBlock(selection: RangeSelection): number {
	const end = selection.isBackward() ? selection.anchor : selection.focus;
	const node = end.getNode();
	// Between two blocks, so the one before it.
	if ($isRootNode(node)) return Math.max(0, end.offset - 1);
	return node.getTopLevelElementOrThrow().getIndexWithinParent();
}
