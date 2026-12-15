import { findPieceStart } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/pieceLocation";
import { TextPieceSource } from "../../../../../../features/ElementViewer/utils/pendingSourceEdits";

const TEXT =
	"The light reactions come first in the leaf.\nThen the dark ones use what they made.\n";

/** The piece `passage` of `TEXT`, taken at its occurrence after `from`. */
function pieceOf(passage: string, from = 0): TextPieceSource {
	const start = TEXT.indexOf(passage, from);
	const end = start + passage.length;
	return {
		kind: "text",
		seq: 0,
		start,
		end,
		text: passage,
		before: TEXT.slice(Math.max(0, start - 24), start),
		after: TEXT.slice(end, end + 24),
	};
}

describe("findPieceStart", () => {
	it.each([
		{ scenario: "nothing changed", text: TEXT, expected: 49 },
		{
			scenario: "text far before it grew",
			text: `Oh! ${TEXT}`,
			expected: 53,
		},
		{
			scenario: "the word right before it changed",
			text: TEXT.replace("Then", "Afterwards"),
			expected: 55,
		},
		{
			scenario: "only the same word elsewhere is left",
			text: TEXT.replace("Then the dark", "Then dark"),
			expected: null,
		},
		{
			scenario: "its split was emptied",
			text: "",
			expected: null,
		},
	])("Should return $expected when $scenario", ({ text, expected }) => {
		// Arrange

		const source = pieceOf("the", TEXT.indexOf("Then"));

		// Act

		const actual = findPieceStart(source, text);

		// Assert

		expect(actual).toBe(expected);
	});
});
