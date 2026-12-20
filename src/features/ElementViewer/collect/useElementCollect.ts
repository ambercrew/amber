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
	dropPendingSourceEdits,
	isSourceEditSaved,
	loadPendingSourceEdits,
	savePendingSourceEdits,
} from "../utils/pendingSourceEdits";
import { ApplySourceEdit, CollectHost, RegisterEditor } from "./collectHost";
import {
	collectedPieceRange,
	useCollectedPieceRanges,
} from "./useCollectedPieceRanges";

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

	const applyPending = useCallback(() => {
		for (const edit of loadPendingSourceEdits(elementId)) {
			if (appliedRef.current.has(edit.id)) continue;
			const apply = editorsRef.current.get(edit.seq);
			if (!apply) continue;
			if (apply(edit)) appliedRef.current.add(edit.id);
			else dropPendingSourceEdits(elementId, ({ id }) => id === edit.id);
		}
	}, [elementId]);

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
					effect: () => applyPending(),
				}),
			),
		[dispatch, applyPending],
	);

	useReadingCommand("remove-highlights", ({ highlightIds }) => {
		savePendingSourceEdits(elementId, [
			// Else one not saved yet would be highlighted again on the next visit.
			...loadPendingSourceEdits(elementId).filter(
				edit =>
					edit.kind !== "highlight" ||
					!highlightIds.includes(edit.extractId),
			),
			// Also for an editor not shown now, like the back of a card being asked.
			...seqs.map(seq => ({
				id: crypto.randomUUID(),
				kind: "unhighlight" as const,
				seq,
				highlightIds,
			})),
		]);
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
