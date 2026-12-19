import { $dfs } from "@lexical/utils";
import { $createRangeSelection, $setSelection, LexicalEditor } from "lexical";
import { $isHighlightNode } from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { EXTRACT_COLOR } from "../utils/highlightColors";
import { SourceEdit, TextPieceSource } from "../utils/pendingSourceEdits";
import { unwrapHighlights } from "../utils/unwrapHighlights";
import { $locatePiece, $readPieceText } from "./pieceLocation";

/** Makes a source edit in its live editor; returns whether that changed it, so there's something to save. */
export function applySourceEdit(
	editor: LexicalEditor,
	edit: SourceEdit,
): boolean {
	return edit.kind === "unhighlight"
		? unwrapHighlights(editor, edit.highlightIds)
		: highlightSources(editor, edit.extractId, edit.sources);
}

function $hasHighlight(id: string) {
	return $dfs().some(({ node }) => $isHighlightNode(node) && node.hasID(id));
}

/**
 * Highlights `sources` as the extract made from them.
 * Returns whether that changed the text: not when an earlier visit did it, or no source is found any more.
 */
function highlightSources(
	editor: LexicalEditor,
	extractId: string,
	sources: TextPieceSource[],
): boolean {
	let changed = false;
	editor.update(
		() => {
			if ($hasHighlight(extractId)) return;
			for (const source of sources) {
				// Located afresh each time, as wrapping the last piece split its text nodes.
				const located = $locatePiece(source, $readPieceText());
				if (!located) continue;
				const selection = $createRangeSelection();
				selection.anchor.set(
					located.anchor.node.getKey(),
					located.anchor.offset,
					located.anchor.type,
				);
				selection.focus.set(
					located.focus.node.getKey(),
					located.focus.offset,
					located.focus.type,
				);
				$setSelection(selection);
				editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, {
					id: extractId,
					color: EXTRACT_COLOR,
				});
			}
			$setSelection(null);
			changed = $hasHighlight(extractId);
		},
		{ discrete: true },
	);
	return changed;
}
