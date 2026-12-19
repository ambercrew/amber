import type { LexicalEditor } from "lexical";
import { $findAnchoredBlock } from "../../../../../components/Editor/plugins/AnchorPlugin/anchorState";
import {
	scrollBlockIntoView,
	scrollElementIntoView,
} from "../../core/scrollBlockIntoView";
import type { Land } from "../../core/useSplitNavigator";

/**
 * Lands on the node anchored as `anchor` itself, as an endnote is one item of a list that's a single
 * top-level block; else on top-level block `block`. `getEditor` is read on landing, once the split is live.
 */
export function landOnAnchor(
	anchor: string,
	block: number,
	getEditor: () => LexicalEditor | undefined,
): Land {
	return (root, scrollElement, opening) => {
		const editor = getEditor();
		const key = editor?.read(() => $findAnchoredBlock(anchor)?.getKey());
		const target = key === undefined ? null : editor?.getElementByKey(key);
		if (target && root.contains(target))
			scrollElementIntoView(target, scrollElement, opening);
		else scrollBlockIntoView(root, block, scrollElement, opening);
	};
}
