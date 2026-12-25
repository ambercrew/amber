import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { promptStarters } from "../../../../features/Ai/utils/promptStarters";

function element(type: AnyElementDto["type"], data: object) {
	return { type, data } as unknown as AnyElementDto;
}

describe("promptStarters", () => {
	it.each([
		[
			"a text learning asset",
			element("learningAsset", { type: "extracted" }),
		],
		["an extract", element("extract", {})],
		["a card", element("card", { content: { type: "cloze" } })],
	])("Should offer prompts when %s is open", (_, open) => {
		// Arrange & Act

		const actual = promptStarters(open);

		// Assert

		expect(actual).not.toHaveLength(0);
	});

	it.each([
		["nothing", null],
		["a folder", element("folder", {})],
		["a PDF", element("learningAsset", { type: "pdf" })],
		[
			"an image occlusion",
			element("card", { content: { type: "imageOcclusion" } }),
		],
	])("Should offer none when the AI can't read %s", (_, open) => {
		// Arrange & Act

		const actual = promptStarters(open);

		// Assert

		expect(actual).toEqual([]);
	});
});
