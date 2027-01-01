import { previewText } from "../../../../features/Ai/utils/contextSnippetPreview";
import {
	snippetPictureReference,
	splitSnippet,
} from "../../../../features/Ai/utils/snippetPictures";

const ID = "a".repeat(64);
const SNIPPET = `A cell ${snippetPictureReference(ID)}\nwith a wall`;

describe("snippetPictures", () => {
	it("Should give the text and pictures in order when a snippet has a picture", () => {
		// Arrange & Act

		const actual = splitSnippet(SNIPPET);

		// Assert

		expect(actual).toEqual(["A cell ", { pictureId: ID }, "\nwith a wall"]);
	});

	it("Should name the picture instead of its id when a snippet is previewed", () => {
		// Arrange & Act

		const actual = previewText(SNIPPET);

		// Assert

		expect(actual).toBe("A cell [Picture]\nwith a wall");
	});
});
