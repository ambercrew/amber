import type { DocumentsCapability } from "@embedpdf/react/runtime";
import type { SelectionCapability } from "@embedpdf/react/selection";
import { readClozePassage } from "../../../../../features/ElementViewer/PdfView/highlights/pdfClozePassage";
import {
	buildHighlightAnnotations,
	type PdfHighlightAnnotation,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightAnnotations";
import {
	PAGE_END,
	pageRange,
	type SelectedPage,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfSelection";

const CHAR_SIZE = 10;

function pageRef(pageIndex: number) {
	return { kind: "objectNumber" as const, objectNumber: pageIndex };
}

/** Where a character is, each line of the page's text on its own row; a line's end isn't drawn. */
function charRect(text: string, index: number) {
	if (text[index] === "\n") return null;
	const lines = text.slice(0, index).split("\n");
	return {
		x: lines[lines.length - 1].length * CHAR_SIZE,
		y: (lines.length - 1) * CHAR_SIZE,
		width: CHAR_SIZE,
		height: CHAR_SIZE,
	};
}

/** The highlight of the element `id` over `passages`, each on the page of `texts` holding it. */
function highlight(
	texts: string[],
	id: string,
	passages: string[],
	type: "extract" | "card" = "extract",
): PdfHighlightAnnotation[] {
	const rects = passages.flatMap(passage => {
		const pageIndex = texts.findIndex(text => text.includes(passage));
		const start = texts[pageIndex].indexOf(passage);
		return Array.from(passage, (_, offset) =>
			charRect(texts[pageIndex], start + offset),
		)
			.filter(rect => rect !== null)
			.map(rect => ({ pageIndex, rect }));
	});
	return buildHighlightAnnotations(rects, id, type, "#FFCD45");
}

/** The cloze text of `selected`, on the first page holding it, its hidden part in brackets. */
async function passageOf(
	texts: string[],
	selected: string,
	highlights: PdfHighlightAnnotation[],
) {
	const pageIndex = texts.findIndex(text => text.includes(selected));
	const start = texts[pageIndex].indexOf(selected);
	const end = start + selected.length;
	const page = pageRef(pageIndex);
	const selectedPage: SelectedPage = {
		pageIndex,
		range: pageRange(page, start, end),
		before: pageRange(page, 0, start),
		after: pageRange(page, end, PAGE_END),
		lineRects: [],
	};
	const { pages, extractId } = await readClozePassage(
		{
			selection: {
				readTextInRange: (range: SelectedPage["range"]) =>
					Promise.resolve(
						texts[range.start.page.objectNumber].slice(
							range.start.index,
							Math.max(range.start.index, range.end.index),
						),
					),
			} as unknown as SelectionCapability,
			documents: {
				getPage: (index: number) =>
					texts[index] === undefined ? null : { ref: pageRef(index) },
			} as unknown as DocumentsCapability,
			textLayouts: {
				read: ({ objectNumber }) =>
					Promise.resolve({
						charCount: texts[objectNumber].length,
						charQuad: index => {
							const rect = charRect(texts[objectNumber], index);
							return (
								rect && {
									upperLeft: { x: rect.x, y: rect.y },
									lowerRight: {
										x: rect.x + rect.width,
										y: rect.y + rect.height,
									},
								}
							);
						},
					}),
			},
		},
		[selectedPage],
		highlights,
	);
	return {
		extractId,
		texts: pages.map(
			({ before, hidden, after }) =>
				before + (hidden && `[${hidden}]`) + after,
		),
	};
}

const PAGE = "One is first. Two is\nnext. Three is last.";

describe("readClozePassage", () => {
	it("Should read the extract's highlight when the selection is inside it", async () => {
		// Arrange

		const highlights = highlight([PAGE], "e1", ["first. Two is\nnext."]);

		// Act

		const { texts: actual } = await passageOf([PAGE], "Two", highlights);

		// Assert

		expect(actual).toEqual(["first. [Two] is\nnext."]);
	});

	it("Should read the shortest highlight when the selection is inside several", async () => {
		// Arrange

		const highlights = [
			...highlight([PAGE], "long", [PAGE]),
			...highlight([PAGE], "short", ["Two is\nnext"]),
		];

		// Act

		const actual = await passageOf([PAGE], "is\nnext", highlights);

		// Assert

		expect(actual).toEqual({
			extractId: "short",
			texts: ["Two [is\nnext]"],
		});
	});

	it.each([
		["is all of the highlight", "Two is", "extract"],
		["is partly outside the highlight", "first. Two", "extract"],
		["is inside another cloze's highlight", "is first. Two is", "card"],
	] as const)(
		"Should read the sentence when the selection %s",
		async (_case, highlighted, type) => {
			// Arrange

			const highlights = highlight([PAGE], "e1", [highlighted], type);

			// Act

			const actual = await passageOf([PAGE], "Two is", highlights);

			// Assert

			expect(actual).toEqual({
				extractId: null,
				texts: ["[Two is]\nnext."],
			});
		},
	);

	it("Should read on to the next page when the highlight goes on there", async () => {
		// Arrange

		const texts = ["Zero. The heart", "pumps blood. More."];
		const highlights = highlight(texts, "e1", [
			"The heart",
			"pumps blood.",
		]);

		// Act

		const { texts: fromFirst } = await passageOf(
			texts,
			"heart",
			highlights,
		);
		const { texts: fromSecond } = await passageOf(
			texts,
			"blood",
			highlights,
		);

		// Assert

		expect(fromFirst).toEqual(["The [heart]", "pumps blood."]);
		expect(fromSecond).toEqual(["The heart", "pumps [blood]."]);
	});

	it("Should go on to the page beside it when the sentence does", async () => {
		// Arrange

		const texts = ["It is stable. The heart\n12", "13\npumps blood. More."];

		// Act

		const { texts: fromFirst } = await passageOf(texts, "heart", []);
		const { texts: fromSecond } = await passageOf(texts, "blood", []);
		const { texts: complete } = await passageOf(texts, "stable", []);

		// Assert

		expect(fromFirst).toEqual(["The [heart]", "pumps blood."]);
		expect(fromSecond).toEqual(["The heart", "pumps [blood]."]);
		expect(complete).toEqual(["It is [stable]."]);
	});

	it("Should read the sentence when only a full stop is left of the highlight", async () => {
		// Arrange

		const highlights = highlight([PAGE], "e1", ["last."]);

		// Act

		const { texts: actual } = await passageOf([PAGE], "last", highlights);

		// Assert

		expect(actual).toEqual(["Three is [last]."]);
	});

	it("Should leave out an extract's other pieces when they're apart from the selection", async () => {
		// Arrange

		const highlights = highlight([PAGE], "e1", ["One is", "Three is"]);

		// Act

		const { texts: actual } = await passageOf([PAGE], "Three", highlights);

		// Assert

		expect(actual).toEqual(["[Three] is"]);
	});
});
