import {
	loadCollectedPieces,
	saveCollectedPieces,
} from "../../../../features/ElementViewer/utils/collectedPiecesStorage";
import { CollectedPiece } from "../../../../types/elements/collectedPiece";
import { ElementId } from "../../../../types/elements/elementId";

const ASSET: ElementId = { type: "learningAsset", id: "asset-1" };

function makePiece(id: string, imageSrc?: string): CollectedPiece {
	return {
		id,
		preview: id,
		...(imageSrc && { imageSrc }),
		content: "",
		source: { kind: "pdf", regions: [] },
	};
}

describe("collectedPiecesStorage", () => {
	it("Should load the saved pieces without their images when they were saved", () => {
		// Arrange

		saveCollectedPieces(ASSET, [
			makePiece("text"),
			makePiece("image", "data:image/png;base64,AA"),
		]);

		// Act

		const actual = loadCollectedPieces(ASSET);

		// Assert

		expect(actual.map(({ id }) => id)).toEqual(["text"]);
	});

	it("Should load no pieces when the saved value is unreadable", () => {
		// Arrange

		localStorage.setItem("collected-pieces.learningAsset.asset-1", "{");

		// Act

		const actual = loadCollectedPieces(ASSET);

		// Assert

		expect(actual).toEqual([]);
	});

	it("Should remove the saved entry when no pieces are left", () => {
		// Arrange

		saveCollectedPieces(ASSET, [makePiece("text")]);

		// Act

		saveCollectedPieces(ASSET, []);

		// Assert

		expect(localStorage.length).toBe(0);
	});
});
