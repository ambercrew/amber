import { parseApprovalParts } from "../../../../api/aiIntegration/dto/approvalField";

describe("parseApprovalParts", () => {
	it("Should split the markdown at its fields when it has several", () => {
		// Arrange

		const markdown =
			'**Front**\n\n<approval-field data-name="front">Q\n\nmore</approval-field>\n\n---\n\n<approval-field data-name="back"></approval-field>';

		// Act

		const actual = parseApprovalParts(markdown);

		// Assert

		expect(actual).toEqual([
			{ markdown: "**Front**\n\n" },
			{ name: "front", markdown: "Q\n\nmore" },
			{ markdown: "\n\n---\n\n" },
			{ name: "back", markdown: "" },
		]);
	});

	it("Should return the markdown as it is when nothing can be edited", () => {
		// Arrange & Act

		const actual = parseApprovalParts("Finish it");

		// Assert

		expect(actual).toEqual([{ markdown: "Finish it" }]);
	});
});
