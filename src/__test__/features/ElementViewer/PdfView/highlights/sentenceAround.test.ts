import { sentenceAround } from "../../../../../features/ElementViewer/PdfView/highlights/sentenceAround";

describe("sentenceAround", () => {
	it.each([
		[
			"the selection is in one sentence",
			{
				before: "First one. The ",
				hidden: "heart",
				after: " pumps blood. Last one.",
			},
			{ before: "The ", hidden: "heart", after: " pumps blood." },
		],
		[
			"a line breaks inside the sentence",
			{
				before: "First one. The\r\nhuman ",
				hidden: "heart",
				after: " pumps\r\nblood. Last one.",
			},
			{
				before: "The\r\nhuman ",
				hidden: "heart",
				after: " pumps\r\nblood.",
			},
		],
		[
			"the selection spans two sentences",
			{
				before: "First one. The ",
				hidden: "heart beats. It",
				after: " pumps. Last one.",
			},
			{ before: "The ", hidden: "heart beats. It", after: " pumps." },
		],
		[
			"the selection takes the space after its sentence",
			{ before: "The ", hidden: "heart beats. ", after: "Last one." },
			{ before: "The ", hidden: "heart beats. ", after: "" },
		],
		[
			"a title and initials are in the sentence",
			{
				before: "First one. It was found by Dr. J. Smith in ",
				hidden: "1900",
				after: " in the U.S. Army. Last one.",
			},
			{
				before: "It was found by Dr. J. Smith in ",
				hidden: "1900",
				after: " in the U.S. Army.",
			},
		],
		[
			"a citation is in the sentence",
			{
				before: "First one. Lee et al. Nature shows ",
				hidden: "it",
				after: " in Fig. A2. Last one.",
			},
			{
				before: "Lee et al. Nature shows ",
				hidden: "it",
				after: " in Fig. A2.",
			},
		],
	])(
		"Should keep only the selection's sentences when %s",
		(_case, page, expected) => {
			// Act

			const actual = sentenceAround([page]);

			// Assert

			expect(actual).toEqual([expected]);
		},
	);

	it("Should keep the sentences beside it when a whole sentence is selected", () => {
		// Arrange

		const page = {
			before: "Zero. First one. ",
			hidden: "It beats",
			after: ". Third one. Last.",
		};

		// Act

		const actual = sentenceAround([page]);

		// Assert

		expect(actual).toEqual([
			{
				before: "First one. ",
				hidden: "It beats",
				after: ". Third one.",
			},
		]);
	});
});
