import { useCallback, useRef } from "react";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { collectedPiecesCommitted } from "../../../stores/collectedPieces/collectedPiecesReducer";
import { ElementId } from "../../../types/elements/elementId";
import { hideElementCreatedNotification } from "../hooks/useElementCreatedNotification";
import { returnPieces, takePieces } from "../utils/collectedPiecesActions";
import {
	dropPendingSourceEdits,
	loadPendingSourceEdits,
	SourceEdit,
} from "../utils/pendingSourceEdits";
import { ApplySourceEdit } from "./collectHost";
import {
	createHighlightGroup,
	HighlightGroup,
	isHighlightEditOf,
} from "./highlightGroup";

type CommittedPieces = ReturnType<typeof collectedPiecesCommitted>["payload"];

/** Keeps the highlights made from collected pieces or removed this visit, so undoing that covers every editor, their elements and the pieces. */
export function useHighlightGroups(elementId: string) {
	const dispatch = useAppDispatch();
	const groupsRef = useRef<HighlightGroup[]>([]);
	/** What each extract made from pieces this visit was made from. */
	const creationsRef = useRef<CommittedPieces[]>([]);

	/** Makes `edit` with `apply`, tied to its group's undo; returns whether it changed the editor. */
	const applyEdit = useCallback(
		(edit: SourceEdit, apply: ApplySourceEdit): boolean => {
			const group = groupsRef.current.find(({ owns }) => owns(edit));
			const reversal = apply(edit, group?.historyOf(edit));
			if (reversal && edit.kind === "unhighlight")
				group?.removedFrom(edit.seq, reversal);
			return reversal !== null;
		},
		[],
	);

	/** Ties the pending highlights of the extract just made from `pieces` together, before they're applied. */
	const startCreation = useCallback(
		(creation: CommittedPieces, applyPending: () => void) => {
			const { elementId: source, extractId, pieces } = creation;
			creationsRef.current.push(creation);
			const extract: ElementId = { type: "extract", id: extractId };
			groupsRef.current.push(
				createHighlightGroup(dispatch, elementId, {
					highlightIds: [extractId],
					elements: [extract],
					highlightEdits: loadPendingSourceEdits(elementId).filter(
						edit => isHighlightEditOf(edit, [extractId]),
					),
					removed: false,
					applyPending,
					onRemoved: () => {
						hideElementCreatedNotification(extract);
						dispatch(returnPieces(source, pieces));
					},
					onRestored: () => dispatch(takePieces(source, pieces)),
				}),
			);
		},
		[dispatch, elementId],
	);

	/** Starts a removal, first cancelling the pending edits that would make its highlights on the next visit. */
	const startRemoval = useCallback(
		(
			highlightIds: string[],
			trashed: ElementId[],
			applyPending: () => void,
		) => {
			const isCancelled = (edit: SourceEdit) =>
				isHighlightEditOf(edit, highlightIds);
			const cancelled =
				loadPendingSourceEdits(elementId).filter(isCancelled);
			dropPendingSourceEdits(elementId, isCancelled);
			/** The pieces the restored extracts took again, which only the notification's Undo had returned. */
			let taken: Pick<
				CommittedPieces,
				"elementId" | "extractId" | "pieces"
			>[] = [];
			const removal = createHighlightGroup(dispatch, elementId, {
				highlightIds,
				elements: trashed,
				highlightEdits: cancelled,
				removed: true,
				applyPending,
				onRestored: ids => {
					taken = creationsRef.current
						.filter(({ extractId }) => ids.includes(extractId))
						.map(({ elementId: source, extractId, pieces }) => ({
							elementId: source,
							extractId,
							pieces: dispatch(takePieces(source, pieces)),
						}));
				},
				onRemoved: ids => {
					for (const {
						elementId: source,
						extractId,
						pieces,
					} of taken)
						if (ids.includes(extractId))
							dispatch(returnPieces(source, pieces));
				},
			});
			groupsRef.current.push(removal);
			return { removal, cancelled };
		},
		[dispatch, elementId],
	);

	return { applyEdit, startCreation, startRemoval };
}
