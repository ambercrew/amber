import { $createTextNode } from "lexical";
import { $unwrapMarkNode } from "@lexical/mark";
import { $dfs } from "@lexical/utils";
import { $isClozeHiddenNode } from "../../../components/Editor/plugins/ClozePlugin/ClozeHiddenNode";
import { $isHighlightNode } from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { $isImageNode } from "../../../components/Editor/plugins/ImagePlugin/ImageNode";

/**
 * Makes content copied from an element its own: unwraps every highlight but `keptHighlightId`'s, writes
 * each hidden part on a front as its answer, and detaches images from their occlusion. A cloze's `{{answer}}`
 * stays as written. `$dfs()` snapshots the tree, so editing it is safe.
 */
export function $prepareCopiedContent(
	keptHighlightId: string | null = null,
): void {
	for (const { node } of $dfs()) {
		if ($isHighlightNode(node) && node.getHighlightId() !== keptHighlightId)
			$unwrapMarkNode(node);
		else if ($isClozeHiddenNode(node))
			node.replace($createTextNode(node.getHiddenText()));
		else if ($isImageNode(node)) node.detachOcclusion();
	}
}
