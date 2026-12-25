import { useEffect, useEffectEvent } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $generateJSONFromSelectedNodes } from "@lexical/clipboard";
import { createDOMRange } from "@lexical/selection";
import {
	$getSelection,
	$isRangeSelection,
	COMMAND_PRIORITY_LOW,
	KEY_DOWN_COMMAND,
} from "lexical";
import {
	SerializedLexicalNodeTree,
	serializedNodesToLexicalJson,
} from "../../../components/Editor/lexicalJsonConversion";
import { $selectionEndBlock } from "../../../components/Editor/plugins/HighlightPlugin/selectionEndBlock";
import { $trimSelectionWhitespace } from "../../../components/Editor/plugins/HighlightPlugin/trimSelectionWhitespace";
import { $addHistoryEffect } from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import { matchesShortcut } from "../../../commands/useAppHotkeys";
import { CREATE_COLLECTED_EXTRACT_SHORTCUT } from "../../../config/shortcuts";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	isSamePiece,
	pieceCollected,
} from "../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectHoveredPieceId,
} from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { CollectedPiece } from "../../../types/elements/collectedPiece";
import { $prepareCopiedContent } from "../utils/prepareCopiedContent";
import { piecePreview } from "../utils/collectedPieces";
import { TextPieceSource } from "../utils/pendingSourceEdits";
import { applySourceEdit } from "./applySourceEdit";
import { CollectHost } from "./collectHost";
import { COLLECT_SELECTION_COMMAND } from "./collectCommands";
import { pieceCollectedEffect } from "./pieceCollectedEffect";
import { $locatePiece, $pieceSource, $readPieceText } from "./pieceLocation";
import { collectRangesKey } from "./useCollectedPieceRanges";

function textSourceIn(
	piece: CollectedPiece,
	seq: number,
): TextPieceSource | null {
	return piece.source.kind === "text" && piece.source.seq === seq
		? piece.source
		: null;
}

interface CollectPluginProps {
	/** Which of the view's editors this is: a learning asset's split, an extract's only one or a card's side. */
	seq: number;
	host: CollectHost;
	/** Called after collecting, with the top-level block the piece ends in. */
	onCollected?: (endBlock: number) => void;
}

/** Collect in one editor of any text view: collects its selection, draws its pieces and takes the source edits made to it. */
export default function CollectPlugin({
	seq,
	host: { ranges: registry, registerEditor },
	onCollected,
}: CollectPluginProps) {
	const [editor] = useLexicalComposerContext();
	const dispatch = useAppDispatch();
	const pieces = useAppSelector(selectCollectedPieces);
	const hoveredPieceId = useAppSelector(selectHoveredPieceId);
	const mine = pieces.filter(piece => textSourceIn(piece, seq));
	const handleCollected = useEffectEvent((endBlock: number) =>
		onCollected?.(endBlock),
	);

	const isCollected = useEffectEvent(
		(piece: Pick<CollectedPiece, "preview" | "source">) =>
			pieces.some(collected => isSamePiece(collected, piece)),
	);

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
					const id = crypto.randomUUID();
					const preview = piecePreview(selectedText);
					// Collected already, it isn't added again, so there'd be nothing to undo.
					if (!isCollected({ preview, source }))
						$addHistoryEffect(pieceCollectedEffect(dispatch, id));
					// The headless conversion can't run inside this editor's update.
					queueMicrotask(() => {
						dispatch(
							pieceCollected({
								id,
								preview,
								content: serializedNodesToLexicalJson(
									nodes,
									$prepareCopiedContent,
								),
								source,
							}),
						);
						handleCollected(endBlock);
					});
					return true;
				},
				COMMAND_PRIORITY_LOW,
			),
		[editor, seq, dispatch],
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
			registerEditor(seq, (edit, history) =>
				applySourceEdit(editor, edit, history),
			),
		[registerEditor, editor, seq],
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
