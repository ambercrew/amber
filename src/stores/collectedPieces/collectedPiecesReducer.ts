import { createAction, createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { PdfHighlightAnnotation } from "../../features/ElementViewer/PdfView/highlights/pdfHighlightAnnotations";
import { CollectedPiece } from "../../types/elements/collectedPiece";
import { ElementId } from "../../types/elements/elementId";

export interface CollectedPiecesState {
	/** The open element's pieces, in the order they'll go into the extract. */
	pieces: CollectedPiece[];
	/** The piece pointed at in the list, drawn solid in the source. */
	hoveredPieceId: string | null;
	/** The open element, whose pieces `pieces` holds. */
	elementId: ElementId | null;
	/** The pieces of elements left this session, captured images included, keyed by `elementKey`. */
	others: Record<string, CollectedPiece[]>;
	/** The elements whose pieces are being made into an extract, as `elementKey`s; kept here as it outlives their view. */
	creating: string[];
	/** The open element's pieces last discarded, for Undo. */
	discarded: CollectedPiece[];
}

export const elementKey = ({ type, id }: ElementId) => `${type}.${id}`;

const initialState: CollectedPiecesState = {
	pieces: [],
	hoveredPieceId: null,
	elementId: null,
	others: {},
	creating: [],
	discarded: [],
};

function isOpen(state: CollectedPiecesState, elementId: ElementId) {
	return (
		state.elementId !== null &&
		elementKey(state.elementId) === elementKey(elementId)
	);
}

/** Whether `a` and `b` were taken from the same place, as the menu stays open after collecting. */
function isSamePiece(a: CollectedPiece, b: CollectedPiece) {
	return (
		a.preview === b.preview &&
		JSON.stringify(a.source) === JSON.stringify(b.source)
	);
}

const collectedPiecesSlice = createSlice({
	name: "collectedPieces",
	initialState,
	reducers: {
		/** Brings back an element's pieces: those left this session, else `saved` by an earlier run. */
		collectionOpened: (
			state,
			action: PayloadAction<{
				elementId: ElementId;
				saved: CollectedPiece[];
			}>,
		) => {
			const key = elementKey(action.payload.elementId);
			state.elementId = action.payload.elementId;
			state.pieces = state.others[key] ?? action.payload.saved;
			state.hoveredPieceId = null;
			state.discarded = [];
			delete state.others[key];
		},
		/** Keeps the open element's pieces aside for when it's opened again. */
		collectionClosed: state => {
			if (state.elementId && state.pieces.length > 0)
				state.others[elementKey(state.elementId)] = state.pieces;
			state.elementId = null;
			state.pieces = [];
			state.hoveredPieceId = null;
			state.discarded = [];
		},
		/** Adds a piece unless it was already collected. Pass its `elementId` when reading it took time, as another element may be open by then. */
		pieceCollected: {
			prepare: (piece: CollectedPiece, elementId?: ElementId) => ({
				payload: piece,
				meta: { elementId },
			}),
			reducer: (
				state,
				{
					payload,
					meta: { elementId },
				}: PayloadAction<
					CollectedPiece,
					string,
					{ elementId?: ElementId }
				>,
			) => {
				const pieces =
					!elementId || isOpen(state, elementId)
						? state.pieces
						: (state.others[elementKey(elementId)] ??= []);
				if (!pieces.some(piece => isSamePiece(piece, payload)))
					pieces.push(payload);
			},
		},
		pieceRemoved: (state, action: PayloadAction<string>) => {
			state.pieces = state.pieces.filter(
				piece => piece.id !== action.payload,
			);
			if (state.hoveredPieceId === action.payload)
				state.hoveredPieceId = null;
		},
		pieceMoved: (
			state,
			action: PayloadAction<{ id: string; toIndex: number }>,
		) => {
			const from = state.pieces.findIndex(
				piece => piece.id === action.payload.id,
			);
			if (from === -1) return;
			const [piece] = state.pieces.splice(from, 1);
			const to = Math.max(
				0,
				Math.min(action.payload.toIndex, state.pieces.length),
			);
			state.pieces.splice(to, 0, piece);
		},
		/** Undoes the last discard, but for the pieces an extract was made from since. */
		discardUndone: state => {
			const { discarded } = state;
			state.pieces = [
				...discarded,
				// Collected since, perhaps from the same place as one that was discarded.
				...state.pieces.filter(
					piece =>
						!discarded.some(other => isSamePiece(other, piece)),
				),
			];
			state.discarded = [];
		},
		/** Takes away the pieces an extract was made from, leaving any collected meanwhile; their element may have been left since. */
		piecesCommitted: (
			state,
			{
				payload: { elementId, ids },
			}: PayloadAction<{ elementId: ElementId; ids: string[] }>,
		) => {
			const left = (pieces: CollectedPiece[]) =>
				pieces.filter(({ id }) => !ids.includes(id));
			if (isOpen(state, elementId)) {
				state.pieces = left(state.pieces);
				state.discarded = left(state.discarded);
				state.hoveredPieceId = null;
				return;
			}
			const key = elementKey(elementId);
			state.others[key] = left(state.others[key] ?? []);
		},
		extractCreationStarted: (state, action: PayloadAction<ElementId>) => {
			state.creating.push(elementKey(action.payload));
		},
		extractCreationEnded: (state, action: PayloadAction<ElementId>) => {
			const ended = elementKey(action.payload);
			state.creating = state.creating.filter(key => key !== ended);
		},
		piecesDiscarded: state => {
			state.discarded = state.pieces;
			state.pieces = [];
			state.hoveredPieceId = null;
		},
		pieceHovered: (state, action: PayloadAction<string | null>) => {
			state.hoveredPieceId = action.payload;
		},
	},
});

export default collectedPiecesSlice.reducer;

export const {
	collectionOpened,
	collectionClosed,
	pieceCollected,
	pieceRemoved,
	pieceMoved,
	discardUndone,
	piecesCommitted,
	extractCreationStarted,
	extractCreationEnded,
	piecesDiscarded,
	pieceHovered,
} = collectedPiecesSlice.actions;

/** Sent once the extract made from `pieces` exists, so each view highlights its pieces as that extract. */
export const collectedPiecesCommitted = createAction<{
	extractId: string;
	pieces: CollectedPiece[];
	/** The PDF pieces' highlights, already saved with the extract. */
	pdfHighlights: PdfHighlightAnnotation[];
}>("collectedPieces/committed");
