import { parseApprovalParts } from "../../../../api/aiIntegration/dto/approvalField";

describe("parseApprovalParts", () => {
	it("Should split the markdown at its fields when it has several", () => {
		// Arrange

		const markdown =
			'Rewrite it as:\n\n<approval-field data-label="Front" data-name="front">Q\n\nmore</approval-field>\n\n<approval-field data-label="Back" data-name="back"></approval-field>\n\n<approval-field data-label="Extra">Note</approval-field>\n\nDone';

		// Act

		const actual = parseApprovalParts(markdown);

		// Assert

		expect(actual).toEqual([
			{ markdown: "Rewrite it as:" },
			{ label: "Front", name: "front", markdown: "Q\n\nmore" },
			{ label: "Back", name: "back", markdown: "" },
			{ label: "Extra", name: undefined, markdown: "Note" },
			{ markdown: "Done" },
		]);
	});

	it("Should return the markdown as it is when nothing can be edited", () => {
		// Arrange & Act

		const actual = parseApprovalParts("Finish it");

		// Assert

		expect(actual).toEqual([{ markdown: "Finish it" }]);
	});
});
