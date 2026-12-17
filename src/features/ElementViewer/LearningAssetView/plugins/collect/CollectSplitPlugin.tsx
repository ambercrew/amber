import { useEffect, useEffectEvent } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $generateJSONFromSelectedNodes } from "@lexical/clipboard";
import { createDOMRange } from "@lexical/selection";
import { $dfs } from "@lexical/utils";
import {
	$createRangeSelection,
	$getSelection,
	$isRangeSelection,
	$setSelection,
	COMMAND_PRIORITY_LOW,
	KEY_DOWN_COMMAND,
	LexicalEditor,
} from "lexical";
import {
	SerializedLexicalNodeTree,
	serializedNodesToLexicalJson,
} from "../../../../../components/Editor/lexicalJsonConversion";
import { $isHighlightNode } from "../../../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { $selectionEndBlock } from "../../../../../components/Editor/plugins/HighlightPlugin/selectionEndBlock";
import { $trimSelectionWhitespace } from "../../../../../components/Editor/plugins/HighlightPlugin/trimSelectionWhitespace";
import { matchesShortcut } from "../../../../../commands/useAppHotkeys";
import { CREATE_COLLECTED_EXTRACT_SHORTCUT } from "../../../../../config/shortcuts";
import useAppDispatch from "../../../../../hooks/useAppDispatch";
import useAppSelector from "../../../../../hooks/useAppSelector";
import { pieceCollected } from "../../../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectHoveredPieceId,
} from "../../../../../stores/collectedPieces/collectedPiecesSelectors";
import { CollectedPiece } from "../../../../../types/elements/collectedPiece";
import { $stripOtherHighlights } from "../../../hooks/useHighlightCreatedHandler";
import { useRecordExtractReadPoint } from "../../../readPoint/readPointContext";
import { TextPieceSource } from "../../../utils/pendingSourceEdits";
import { unwrapHighlights } from "../../../utils/unwrapHighlights";
import { piecePreview } from "../../../utils/collectedPieces";
import { EXTRACT_COLOR } from "../../../utils/highlightColors";
import { useSplit } from "../../core/readerCoreContext";
import { COLLECT_SELECTION_COMMAND } from "./collectCommands";
import { collectRangesKey, useCollect } from "./collectContext";
import { $locatePiece, $pieceSource, $readPieceText } from "./pieceLocation";

function textSourceIn(
	piece: CollectedPiece,
	seq: number,
): TextPieceSource | null {
	return piece.source.kind === "text" && piece.source.seq === seq
		? piece.source
		: null;
}

/** Collects this split's selection, moving the read point as an extract does, draws its collected pieces, and highlights them once their extract exists. */
export default function CollectSplitPlugin() {
	const [editor] = useLexicalComposerContext();
	const seq = useSplit();
	const dispatch = useAppDispatch();
	const { ranges: registry, registerSplit } = useCollect();
	const recordReadPoint = useRecordExtractReadPoint();
	const pieces = useAppSelector(selectCollectedPieces);
	const hoveredPieceId = useAppSelector(selectHoveredPieceId);
	const mine = pieces.filter(piece => textSourceIn(piece, seq));

	useEffect(
		() =>
			editor.registerCommand(
				COLLECT_SELECTION_COMMAND,
				() => {
					const current = $getSelection();
					if (!$isRangeSelection(current) || current.isCollapsed())
						return false;
					// Trimmed as a copy, as the menu stays open at the selection's end and would move with it.
					const selection = current.clone();
					$trimSelectionWhitespace(selection);
					const selectedText = selection.getTextContent();
					if (!selectedText.trim()) return false;
					const source = $pieceSource(selection, seq);
					if (!source) return false;
					const nodes =
						$generateJSONFromSelectedNodes<SerializedLexicalNodeTree>(
							editor,
							selection,
						).nodes;
					const endBlock = $selectionEndBlock(selection);
					// The headless conversion can't run inside this editor's update.
					queueMicrotask(() => {
						dispatch(
							pieceCollected({
								id: crypto.randomUUID(),
								preview: piecePreview(selectedText),
								content: serializedNodesToLexicalJson(
									nodes,
									() => $stripOtherHighlights(""),
								),
								source,
							}),
						);
						recordReadPoint(seq, endBlock);
					});
					return true;
				},
				COMMAND_PRIORITY_LOW,
			),
		[editor, seq, dispatch, recordReadPoint],
	);

	const key = collectRangesKey(seq);
	const markHovered = useEffectEvent(() => {
		const hovered = mine.findIndex(({ id }) => id === hoveredPieceId);
		if (hovered !== -1)
			registry.setCurrent(registry.getRanges(key)?.[hovered] ?? null);
	});
	useEffect(() => {
		// Most splits hold no piece, and shouldn't redraw the others' on every edit.
		if (mine.length === 0) return;
		const recompute = () => {
			editor.getEditorState().read(() => {
				const pieceText = $readPieceText();
				registry.setAll(
					key,
					mine.map(piece => {
						const located = $locatePiece(
							textSourceIn(piece, seq)!,
							pieceText,
						);
						return located
							? createDOMRange(
									editor,
									located.anchor.node,
									located.anchor.offset,
									located.focus.node,
									located.focus.offset,
								)
							: null;
					}),
				);
			});
			markHovered();
		};
		recompute();
		const unregister = editor.registerUpdateListener(
			({ dirtyElements, dirtyLeaves }) => {
				// The caret moving leaves the text, and so the ranges, as they were.
				if (dirtyElements.size > 0 || dirtyLeaves.size > 0) recompute();
			},
		);
		return () => {
			unregister();
			registry.clear(key);
		};
	}, [editor, seq, key, registry, mine]);
	useEffect(() => markHovered(), [hoveredPieceId]);

	useEffect(
		() =>
			registerSplit(seq, edit => {
				if (edit.kind === "unhighlight")
					return unwrapHighlights(editor, edit.highlightIds);
				return highlightSources(editor, edit.extractId, edit.sources);
			}),
		[registerSplit, editor, seq],
	);

	// Else Lexical takes the shortcut for Enter, breaking the line as the extract is made.
	const hasPieces = pieces.length > 0;
	useEffect(() => {
		if (!hasPieces) return;
		return editor.registerCommand(
			KEY_DOWN_COMMAND,
			event => {
				if (!matchesShortcut(CREATE_COLLECTED_EXTRACT_SHORTCUT, event))
					return false;
				event.preventDefault();
				return true;
			},
			COMMAND_PRIORITY_LOW,
		);
	}, [editor, hasPieces]);

	return null;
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
