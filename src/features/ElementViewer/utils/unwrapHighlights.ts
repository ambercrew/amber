import { LexicalEditor } from "lexical";
import { $unwrapMarkNode } from "@lexical/mark";
import { $dfs } from "@lexical/utils";
import { $isHighlightNode } from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";

// One highlight can span several mark nodes (e.g. across paragraphs), so every
// node sharing a removed id is unwrapped, not just those under the selection. Returns whether any was.
export function unwrapHighlights(
	editor: LexicalEditor,
	highlightIds: string[],
): boolean {
	let changed = false;
	editor.update(
		() => {
			for (const { node } of $dfs()) {
				if (
					$isHighlightNode(node) &&
					highlightIds.includes(node.getHighlightId())
				) {
					$unwrapMarkNode(node);
					changed = true;
				}
			}
		},
		{ discrete: true },
	);
	return changed;
}
