import { setupStore } from "../../../stores/store";
import {
	collectionClosed,
	collectionOpened,
	discardUndone,
	pieceCollected,
	pieceHovered,
	pieceMoved,
	pieceRemoved,
	piecesCommitted,
	piecesDiscarded,
} from "../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectHoveredPieceId,
} from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { CollectedPiece } from "../../../types/elements/collectedPiece";
import { ElementId } from "../../../types/elements/elementId";

const ASSET: ElementId = { type: "learningAsset", id: "asset-1" };
const OTHER: ElementId = { type: "learningAsset", id: "asset-2" };

function makePiece(id: string): CollectedPiece {
	return {
		id,
		preview: id,
		content: "",
		source: {
			kind: "text",
			seq: 0,
			start: 0,
			end: 1,
			text: id,
			before: "",
			after: "",
		},
	};
}

function storeWith(...ids: string[]) {
	const store = setupStore();
	for (const id of ids) store.dispatch(pieceCollected(makePiece(id)));
	return store;
}

function ids(store: ReturnType<typeof setupStore>) {
	return selectCollectedPieces(store.getState()).map(({ id }) => id);
}

describe("collectedPiecesReducer", () => {
	it("Should keep pieces in the order they were collected when several are collected", () => {
		// Arrange & Act

		const store = storeWith("a", "b", "c");

		// Assert

		expect(ids(store)).toEqual(["a", "b", "c"]);
	});

	it("Should move a piece to the given place when it's moved", () => {
		// Arrange

		const store = storeWith("a", "b", "c");

		// Act

		store.dispatch(pieceMoved({ id: "c", toIndex: 0 }));

		// Assert

		expect(ids(store)).toEqual(["c", "a", "b"]);
	});

	it("Should keep a moved piece in the list when moved past the end", () => {
		// Arrange

		const store = storeWith("a", "b");

		// Act

		store.dispatch(pieceMoved({ id: "a", toIndex: 9 }));

		// Assert

		expect(ids(store)).toEqual(["b", "a"]);
	});

	it("Should stop pointing at a piece when it's removed", () => {
		// Arrange

		const store = storeWith("a", "b");
		store.dispatch(pieceHovered("a"));

		// Act

		store.dispatch(pieceRemoved("a"));

		// Assert

		expect(ids(store)).toEqual(["b"]);
		expect(selectHoveredPieceId(store.getState())).toBeNull();
	});

	it("Should bring the pieces back when a discard is undone", () => {
		// Arrange

		const store = storeWith("a", "b");
		store.dispatch(piecesDiscarded());

		// Act

		store.dispatch(discardUndone());

		// Assert

		expect(ids(store)).toEqual(["a", "b"]);
	});

	it("Should bring back an element's pieces when it's opened again this session", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(collectionOpened({ elementId: ASSET, saved: [] }));
		store.dispatch(pieceCollected(makePiece("a")));
		store.dispatch(collectionClosed());
		store.dispatch(collectionOpened({ elementId: OTHER, saved: [] }));
		store.dispatch(collectionClosed());

		// Act

		store.dispatch(
			collectionOpened({ elementId: ASSET, saved: [makePiece("stale")] }),
		);

		// Assert

		expect(ids(store)).toEqual(["a"]);
	});

	it("Should use the saved pieces when the element wasn't opened this session", () => {
		// Arrange

		const store = setupStore();

		// Act

		store.dispatch(
			collectionOpened({ elementId: ASSET, saved: [makePiece("saved")] }),
		);

		// Assert

		expect(ids(store)).toEqual(["saved"]);
	});

	it("Should show no pieces when another element is opened", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(collectionOpened({ elementId: ASSET, saved: [] }));
		store.dispatch(pieceCollected(makePiece("a")));
		store.dispatch(collectionClosed());

		// Act

		store.dispatch(collectionOpened({ elementId: OTHER, saved: [] }));

		// Assert

		expect(ids(store)).toEqual([]);
	});

	it("Should keep pieces collected since when the discard of older ones is undone", () => {
		// Arrange

		const store = storeWith("a", "b");
		store.dispatch(piecesDiscarded());
		store.dispatch(pieceCollected(makePiece("c")));

		// Act

		store.dispatch(discardUndone());

		// Assert

		expect(ids(store)).toEqual(["a", "b", "c"]);
	});

	it("Should list a passage once when it was collected again before the discard is undone", () => {
		// Arrange

		const store = storeWith("a", "b");
		store.dispatch(piecesDiscarded());
		store.dispatch(pieceCollected({ ...makePiece("a"), id: "again" }));

		// Act

		store.dispatch(discardUndone());

		// Assert

		expect(ids(store)).toEqual(["a", "b"]);
	});

	it("Should bring back only the pieces not in an extract when the discard is undone", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			collectionOpened({
				elementId: ASSET,
				saved: ["a", "b"].map(makePiece),
			}),
		);
		store.dispatch(piecesDiscarded());
		store.dispatch(piecesCommitted({ elementId: ASSET, ids: ["a"] }));

		// Act

		store.dispatch(discardUndone());

		// Assert

		expect(ids(store)).toEqual(["b"]);
	});

	it("Should file a piece under its own element when another is open by then", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(collectionOpened({ elementId: OTHER, saved: [] }));

		// Act

		store.dispatch(pieceCollected(makePiece("a"), ASSET));

		// Assert

		expect(ids(store)).toEqual([]);
		store.dispatch(collectionClosed());
		store.dispatch(collectionOpened({ elementId: ASSET, saved: [] }));
		expect(ids(store)).toEqual(["a"]);
	});

	it("Should leave pieces collected meanwhile when others become an extract", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(collectionOpened({ elementId: ASSET, saved: [] }));
		store.dispatch(pieceCollected(makePiece("a")));
		store.dispatch(pieceCollected(makePiece("b")));

		// Act

		store.dispatch(piecesCommitted({ elementId: ASSET, ids: ["a"] }));

		// Assert

		expect(ids(store)).toEqual(["b"]);
	});

	it("Should add a piece only once when it's collected again", () => {
		// Arrange

		const store = storeWith("a");

		// Act

		store.dispatch(pieceCollected({ ...makePiece("a"), id: "again" }));

		// Assert

		expect(ids(store)).toEqual(["a"]);
	});
});
