import { ElementId } from "../../types/elements/elementId";
import { RootState } from "../store";
import { elementKey } from "./collectedPiecesReducer";

export const selectCollectedPieces = (state: RootState) =>
	state.collectedPieces.pieces;
export const selectHoveredPieceId = (state: RootState) =>
	state.collectedPieces.hoveredPieceId;
export const selectCollectedPiecesElementId = (state: RootState) =>
	state.collectedPieces.elementId;

/** An element's pieces this session, whether it's open or was left. */
export const selectCollectedPiecesOf = (
	{ collectedPieces }: RootState,
	elementId: ElementId,
) =>
	collectedPieces.elementId &&
	elementKey(collectedPieces.elementId) === elementKey(elementId)
		? collectedPieces.pieces
		: (collectedPieces.others[elementKey(elementId)] ?? []);

/** The pieces Undo would bring back. */
export const selectDiscardedPieces = (state: RootState) =>
	state.collectedPieces.discarded;

/** Whether an element's pieces are being made into an extract, even if it was left meanwhile. */
export const selectIsCreatingExtractOf = (
	{ collectedPieces }: RootState,
	elementId: ElementId,
) => collectedPieces.creating.includes(elementKey(elementId));
