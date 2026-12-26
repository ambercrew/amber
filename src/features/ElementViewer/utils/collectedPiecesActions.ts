import {
	extractUndone,
	piecesCommitted,
} from "../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPiecesOf } from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { AppDispatch, RootState } from "../../../stores/store";
import { CollectedPiece } from "../../../types/elements/collectedPiece";
import { ElementId } from "../../../types/elements/elementId";
import { saveCollectedPieces } from "./collectedPiecesStorage";

// Both save the pieces themselves, as `useCollectedPieces` does only while their element is open.

/** Brings back the pieces of an extract that was undone. */
export const returnPieces =
	(elementId: ElementId, pieces: CollectedPiece[]) =>
	(dispatch: AppDispatch, getState: () => RootState) => {
		dispatch(extractUndone({ elementId, pieces }));
		saveCollectedPieces(
			elementId,
			selectCollectedPiecesOf(getState(), elementId),
		);
	};

/** Takes the pieces an extract has out of the list; returns those that were in it. */
export const takePieces =
	(elementId: ElementId, pieces: CollectedPiece[]) =>
	(dispatch: AppDispatch, getState: () => RootState): CollectedPiece[] => {
		const ids = pieces.map(({ id }) => id);
		const taken = selectCollectedPiecesOf(getState(), elementId).filter(
			({ id }) => ids.includes(id),
		);
		dispatch(piecesCommitted({ elementId, ids }));
		saveCollectedPieces(
			elementId,
			selectCollectedPiecesOf(getState(), elementId),
		);
		return taken;
	};
