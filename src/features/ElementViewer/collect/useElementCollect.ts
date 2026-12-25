import { useCallback, useEffect, useMemo, useRef } from "react";
import { addListener } from "@reduxjs/toolkit";
import { useReadingCommand } from "../../../commands/readingCommands";
import { useMainScrollElement } from "../../../components/AppLayout/appLayoutContext";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { collectedPiecesCommitted } from "../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPieces } from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { landOnRange } from "../LearningAssetView/core/landOnRange";
import {
	addPendingSourceEdits,
	dropPendingSourceEdits,
	isSourceEditSaved,
	loadPendingSourceEdits,
} from "../utils/pendingSourceEdits";
import { useRemoveHighlightsCommand } from "../hooks/useRemoveHighlightsCommand";
import { ApplySourceEdit, CollectHost, RegisterEditor } from "./collectHost";
import {
	collectedPieceRange,
	useCollectedPieceRanges,
} from "./useCollectedPieceRanges";
import { useHighlightGroups } from "./useHighlightGroups";

/**
 * Collect for an element of a few editors, `seqs` (an extract's one, a card's sides): highlights the pieces once
 * their extract exists. An edit waits for its editor to be live, then for `onEditorSaved`, so none is lost.
 */
export function useElementCollect(
	elementId: string,
	seqs: readonly number[],
): CollectHost & {
	/** To be called with the content each time an editor's has been saved. */
	onEditorSaved: (seq: number, content: string) => void;
} {
	const dispatch = useAppDispatch();
	const scrollElement = useMainScrollElement();
	const pieces = useAppSelector(selectCollectedPieces);
	const ranges = useCollectedPieceRanges();
	const editorsRef = useRef(new Map<number, ApplySourceEdit>());
	/** The edits made in an editor this visit, which stay pending until it's saved. */
	const appliedRef = useRef(new Set<string>());

	const { applyEdit, startCreation, startRemoval } =
		useHighlightGroups(elementId);

	const applyPending = useCallback(() => {
		for (const edit of loadPendingSourceEdits(elementId)) {
			if (appliedRef.current.has(edit.id)) continue;
			const apply = editorsRef.current.get(edit.seq);
			if (!apply) continue;
			if (applyEdit(edit, apply)) appliedRef.current.add(edit.id);
			else dropPendingSourceEdits(elementId, ({ id }) => id === edit.id);
		}
	}, [elementId, applyEdit]);

	const registerEditor = useCallback<RegisterEditor>(
		(seq, apply) => {
			const editors = editorsRef.current;
			editors.set(seq, apply);
			// Once the editor's other plugins are set up too, as they save the edit.
			queueMicrotask(() => {
				if (editors.get(seq) === apply) applyPending();
			});
			return () => {
				if (editors.get(seq) === apply) editors.delete(seq);
			};
		},
		[applyPending],
	);

	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: collectedPiecesCommitted,
					effect: ({ payload }) => {
						startCreation(payload, applyPending);
						applyPending();
					},
				}),
			),
		[dispatch, startCreation, applyPending],
	);

	useRemoveHighlightsCommand(elementId, ({ highlightIds, trashed = [] }) => {
		const { removal } = startRemoval(highlightIds, trashed, applyPending);
		// Also for an editor not shown now, like the back of a card being asked.
		addPendingSourceEdits(elementId, seqs.map(removal.removalFor));
		applyPending();
	});

	useReadingCommand("reveal-collected-piece", ({ pieceId }) => {
		const range = collectedPieceRange(ranges, pieces, pieceId);
		if (range && scrollElement) landOnRange(range, scrollElement);
	});

	const onEditorSaved = useCallback(
		(seq: number, content: string) =>
			dropPendingSourceEdits(
				elementId,
				edit => edit.seq === seq && isSourceEditSaved(edit, content),
			),
		[elementId],
	);

	return useMemo(
		() => ({ ranges, registerEditor, onEditorSaved }),
		[ranges, registerEditor, onEditorSaved],
	);
}
