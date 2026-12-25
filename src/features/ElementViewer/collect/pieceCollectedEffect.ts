import { HistoryEffect } from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import {
	pieceCollected,
	pieceRemoved,
} from "../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectCollectedPiecesElementId,
	selectIsCreatingExtractOf,
} from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { AppDispatch, RootState } from "../../../stores/store";
import { CollectedPiece } from "../../../types/elements/collectedPiece";

/** For collecting a piece: undoing it takes the piece back, unless it was removed, discarded or made an extract since. */
export function pieceCollectedEffect(
	dispatch: AppDispatch,
	pieceId: string,
): HistoryEffect {
	let takenBack: CollectedPiece | undefined;

	const takeBack =
		() => (dispatch: AppDispatch, getState: () => RootState) => {
			const openId = selectCollectedPiecesElementId(getState());
			// The extract being made already has it.
			if (openId && selectIsCreatingExtractOf(getState(), openId)) return;
			takenBack = selectCollectedPieces(getState()).find(
				({ id }) => id === pieceId,
			);
			if (takenBack) dispatch(pieceRemoved(pieceId));
		};

	return {
		undo: () => dispatch(takeBack()),
		redo: () => {
			if (takenBack) dispatch(pieceCollected(takenBack));
			takenBack = undefined;
		},
	};
}
