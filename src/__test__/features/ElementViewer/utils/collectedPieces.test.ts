import {
	combinePieceContents,
	piecePreview,
} from "../../../../features/ElementViewer/utils/collectedPieces";
import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { CollectedPiece } from "../../../../types/elements/collectedPiece";

function makePiece(html: string): CollectedPiece {
	return {
		id: crypto.randomUUID(),
		preview: "",
		content: htmlToLexicalJson(html),
		source: { kind: "pdf", regions: [] },
	};
}

function paragraphTexts(content: string): string[] {
	const root = (
		JSON.parse(content) as {
			root: { children: { children: { text: string }[] }[] };
		}
	).root;
	return root.children.map(block =>
		block.children.map(({ text }) => text).join(""),
	);
}

describe("piecePreview", () => {
	it("Should join lines into one when the text spans several", () => {
		// Act

		const preview = piecePreview("  first\n\nsecond  ");

		// Assert

		expect(preview).toBe("first second");
	});

	it("Should cut the text short with an ellipsis when it's long", () => {
		// Act

		const preview = piecePreview("a".repeat(500));

		// Assert

		expect(preview).toHaveLength(121);
		expect(preview.endsWith("…")).toBe(true);
	});
});

describe("combinePieceContents", () => {
	it("Should put every piece's blocks in one document in the pieces' order when there are several", () => {
		// Arrange

		const pieces = [makePiece("<p>Second</p>"), makePiece("<p>First</p>")];

		// Act

		const content = combinePieceContents(pieces);

		// Assert

		expect(paragraphTexts(content)).toEqual(["Second", "First"]);
	});
});
