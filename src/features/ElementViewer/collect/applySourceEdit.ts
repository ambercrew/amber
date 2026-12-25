import { $unwrapMarkNode } from "@lexical/mark";
import { $dfs } from "@lexical/utils";
import {
	$createRangeSelection,
	$setSelection,
	LexicalEditor,
	SKIP_DOM_SELECTION_TAG,
	SKIP_SCROLL_INTO_VIEW_TAG,
} from "lexical";
import { $isHighlightNode } from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import {
	$addHistoryEffect,
	HistoryEffect,
	stepHistoryQuietly,
} from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { EXTRACT_COLOR } from "../utils/highlightColors";
import { SourceEdit, TextPieceSource } from "../utils/pendingSourceEdits";
import { EditHistory } from "./collectHost";
import { $locatePiece, $pieceSource, $readPieceText } from "./pieceLocation";

/** Makes a source edit in its live editor (see `ApplySourceEdit`). */
export function applySourceEdit(
	editor: LexicalEditor,
	edit: SourceEdit,
	history?: EditHistory,
): SourceEdit[] | null {
	if (edit.kind === "highlight") {
		const { extractId, sources } = edit;
		if (editor.read(() => $hasHighlight(extractId))) return null;
		const stepped = stepInstead(editor, history);
		return highlightSources(editor, extractId, sources, history?.effect) ||
			stepped
			? []
			: null;
	}
	const { highlightIds, seq } = edit;
	if (!editor.read(() => highlightIds.some($hasHighlight))) return null;
	const reversal = editor.read(() =>
		$editsHighlightingAgain(highlightIds, seq),
	);
	stepInstead(editor, history);
	// Whatever a step didn't cover.
	unwrapHighlights(editor, highlightIds, history?.effect);
	return reversal;
}

/** Steps through the editor's history when that makes the edit, as a new step would have Ctrl+Z there reverse it. */
function stepInstead(editor: LexicalEditor, history?: EditHistory): boolean {
	if (!history?.reversed) return false;
	const { effect, reversed } = history;
	let stepped = false;
	while (
		stepHistoryQuietly(editor, reversed, "undo") ||
		stepHistoryQuietly(editor, effect, "redo")
	)
		stepped = true;
	return stepped;
}

/** The edits that would highlight the extracts' passages again; a card's highlight is only ever in the editor it was made in. */
function $editsHighlightingAgain(
	highlightIds: string[],
	seq: number,
): SourceEdit[] {
	const sources = new Map<string, TextPieceSource[]>();
	for (const { node } of $dfs()) {
		if (!$isHighlightNode(node) || node.getColor() !== EXTRACT_COLOR)
			continue;
		const id = node.getHighlightId();
		if (!highlightIds.includes(id)) continue;
		const selection = $createRangeSelection();
		selection.anchor.set(node.getKey(), 0, "element");
		selection.focus.set(node.getKey(), node.getChildrenSize(), "element");
		const source = $pieceSource(selection, seq);
		if (source) sources.set(id, [...(sources.get(id) ?? []), source]);
	}
	return [...sources].map(([extractId, ofExtract]) => ({
		id: crypto.randomUUID(),
		kind: "highlight",
		seq,
		extractId,
		sources: ofExtract,
	}));
}

/** Keeps an edit made while the reader is elsewhere from scrolling to that editor's caret, or taking the focus to it. */
function backgroundEditTags(editor: LexicalEditor) {
	const root = editor.getRootElement();
	const focused = !!root && root.contains(document.activeElement);
	return focused
		? [SKIP_SCROLL_INTO_VIEW_TAG]
		: [SKIP_SCROLL_INTO_VIEW_TAG, SKIP_DOM_SELECTION_TAG];
}

// One highlight can span several mark nodes (e.g. across paragraphs), so every node sharing a removed id is unwrapped.
function unwrapHighlights(
	editor: LexicalEditor,
	highlightIds: string[],
	effect?: HistoryEffect,
) {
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
			if (changed && effect) $addHistoryEffect(effect);
		},
		{ discrete: true, tag: backgroundEditTags(editor) },
	);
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
	effect?: HistoryEffect,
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
			if (changed && effect) $addHistoryEffect(effect);
		},
		{ discrete: true, tag: backgroundEditTags(editor) },
	);
	return changed;
}
