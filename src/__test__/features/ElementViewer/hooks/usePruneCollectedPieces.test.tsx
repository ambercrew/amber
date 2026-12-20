import { listen } from "@tauri-apps/api/event";
import { renderHook } from "@testing-library/react";
import { ELEMENTS_DELETED_EVENT } from "../../../../api/trash/events/elementsDeletedEvent";
import { usePruneCollectedPieces } from "../../../../features/ElementViewer/hooks/usePruneCollectedPieces";
import {
	loadCollectedPieces,
	saveCollectedPieces,
} from "../../../../features/ElementViewer/utils/collectedPiecesStorage";
import { CollectedPiece } from "../../../../types/elements/collectedPiece";
import { ElementId } from "../../../../types/elements/elementId";

vi.mock("@tauri-apps/api/event", () => ({
	listen: vi.fn(() => Promise.resolve(() => {})),
}));

const DELETED: ElementId = { type: "learningAsset", id: "asset-1" };
const KEPT: ElementId = { type: "learningAsset", id: "asset-2" };
const PIECE: CollectedPiece = {
	id: "a",
	preview: "a",
	content: "",
	source: { kind: "pdf", regions: [] },
};

describe("usePruneCollectedPieces", () => {
	beforeEach(() => localStorage.clear());

	it("Should drop only the deleted element's pieces when elements are deleted for good", () => {
		// Arrange

		saveCollectedPieces(DELETED, [PIECE]);
		saveCollectedPieces(KEPT, [PIECE]);
		renderHook(() => usePruneCollectedPieces());
		const [, handler] = vi.mocked(listen).mock.calls[0];

		// Act

		handler({
			event: ELEMENTS_DELETED_EVENT,
			id: 0,
			payload: { elementIds: [DELETED] },
		});

		// Assert

		expect(loadCollectedPieces(DELETED)).toEqual([]);
		expect(loadCollectedPieces(KEPT)).toHaveLength(1);
	});
});
