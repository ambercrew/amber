import type { DocumentsCapability } from "@embedpdf/react/runtime";
import type { SelectionCapability } from "@embedpdf/react/selection";
import type {
	PdfTextLayout,
	PdfTextLayouts,
} from "../core/pdfTextLayoutPlugin";
import type { ClozePageText } from "./pdfFloatingMenuContent";
import {
	type PageRect,
	type PdfHighlightAnnotation,
	toPageRect,
} from "./pdfHighlightAnnotations";
import { PAGE_END, pageRange, type SelectedPage } from "./pdfSelection";
import { hasContext, sentenceAround } from "./sentenceAround";

interface PdfSources {
	selection: SelectionCapability;
	documents: DocumentsCapability;
	textLayouts: PdfTextLayouts;
}

interface CharPosition {
	pageIndex: number;
	index: number;
}

/** From its first character to its last, both included. */
interface Passage {
	first: CharPosition;
	last: CharPosition;
}

/** A cloze's text, by page, and the extract whose highlight it is, if any. */
export interface ClozePassage {
	pages: ClozePageText[];
	extractId: string | null;
}

/** Reads the shortest extract's highlight the selection is inside, or else the selection's sentence. */
export async function readClozePassage(
	sources: PdfSources,
	pages: SelectedPage[],
	highlights: PdfHighlightAnnotation[],
): Promise<ClozePassage> {
	const extractIds = new Set(
		highlights
			.filter(
				({ custom, pageIndex }) =>
					custom.elementType === "extract" &&
					pageIndex === pages[0].pageIndex,
			)
			.map(({ custom }) => custom.elementId),
	);
	const passages = await Promise.all(
		Array.from(extractIds, async extractId => {
			const passage = await findHighlightedPassage(
				sources,
				pages,
				highlights.filter(
					({ custom }) => custom.elementId === extractId,
				),
			);
			return {
				extractId,
				pages: passage
					? await readPassage(sources, pages, passage)
					: [],
			};
		}),
	);
	const [shortest] = passages
		.filter(passage => passage.pages.some(hasContext))
		.sort((a, b) => textLength(a.pages) - textLength(b.pages));
	return (
		shortest ?? {
			pages: sentenceAround(await readWithNeighbors(sources, pages)),
			extractId: null,
		}
	);
}

/** The selected pages' text, and the whole of the page before and after, where a sentence may go on. */
async function readWithNeighbors(
	sources: PdfSources,
	pages: SelectedPage[],
): Promise<ClozePageText[]> {
	const { selection, documents } = sources;
	const readWhole = async (pageIndex: number): Promise<ClozePageText[]> => {
		const page = documents.getPage(pageIndex);
		if (!page) return [];
		const before = await selection.readTextInRange(
			pageRange(page.ref, 0, PAGE_END),
		);
		return [{ before, hidden: "", after: "" }];
	};
	const [previous, selected, next] = await Promise.all([
		readWhole(pages[0].pageIndex - 1),
		Promise.all(
			pages.map(({ before, range, after }) =>
				readParts(sources, before, range, after),
			),
		),
		readWhole(pages[pages.length - 1].pageIndex + 1),
	]);
	return [...previous, ...selected, ...next];
}

/** The run of highlighted characters around the selection, `null` when some of the selection isn't highlighted. */
async function findHighlightedPassage(
	{ documents, textLayouts }: PdfSources,
	pages: SelectedPage[],
	highlights: PdfHighlightAnnotation[],
): Promise<Passage | null> {
	const rectsOn = (pageIndex: number) =>
		highlights
			.filter(highlight => highlight.pageIndex === pageIndex)
			.flatMap(({ segmentRects }) => segmentRects.map(toPageRect));
	const layoutOf = (pageIndex: number) =>
		textLayouts.read(documents.getPage(pageIndex)!.ref);

	for (const { pageIndex, range } of pages) {
		const layout = await layoutOf(pageIndex);
		const rects = rectsOn(pageIndex);
		const end = Math.min(range.end.index, layout.charCount);
		for (let index = range.start.index; index < end; index++)
			if (isHighlighted(layout, index, rects) === false) return null;
	}

	/** The last highlighted character from `from` on, or back from it, going on to the next page at a page's end. */
	const reach = async (
		from: CharPosition,
		step: 1 | -1,
	): Promise<CharPosition> => {
		let reached = from;
		let { pageIndex } = from;
		let index = from.index + step;
		for (;;) {
			const rects = rectsOn(pageIndex);
			if (rects.length === 0) return reached;
			const layout = await layoutOf(pageIndex);
			if (index === PAGE_END) index = layout.charCount - 1;
			for (; index >= 0 && index < layout.charCount; index += step) {
				const highlighted = isHighlighted(layout, index, rects);
				if (highlighted === false) return reached;
				if (highlighted) reached = { pageIndex, index };
			}
			pageIndex += step;
			index = step === 1 ? 0 : PAGE_END;
		}
	};
	const start = pages[0];
	const end = pages[pages.length - 1];
	const endLayout = await layoutOf(end.pageIndex);
	return {
		first: await reach(
			{ pageIndex: start.pageIndex, index: start.range.start.index },
			-1,
		),
		last: await reach(
			{
				pageIndex: end.pageIndex,
				index: Math.min(end.range.end.index, endLayout.charCount) - 1,
			},
			1,
		),
	};
}

/** Whether the character's middle is in one of `rects`, `null` when it isn't drawn. */
function isHighlighted(
	layout: PdfTextLayout,
	index: number,
	rects: PageRect[],
): boolean | null {
	const quad = layout.charQuad(index);
	if (!quad) return null;
	const x = (quad.upperLeft.x + quad.lowerRight.x) / 2;
	const y = (quad.upperLeft.y + quad.lowerRight.y) / 2;
	return rects.some(
		rect =>
			x >= rect.x &&
			x <= rect.x + rect.width &&
			y >= rect.y &&
			y <= rect.y + rect.height,
	);
}

/** The passage's text, split around the selection on the pages it's on. */
function readPassage(
	sources: PdfSources,
	pages: SelectedPage[],
	{ first, last }: Passage,
): Promise<ClozePageText[]> {
	const pageIndexes = Array.from(
		{ length: last.pageIndex - first.pageIndex + 1 },
		(_, offset) => first.pageIndex + offset,
	);
	return Promise.all(
		pageIndexes.map(pageIndex => {
			const { ref } = sources.documents.getPage(pageIndex)!;
			const start = pageIndex === first.pageIndex ? first.index : 0;
			const end =
				pageIndex === last.pageIndex ? last.index + 1 : PAGE_END;
			const range =
				pages.find(page => page.pageIndex === pageIndex)?.range ??
				pageRange(ref, end, end);
			return readParts(
				sources,
				pageRange(ref, start, range.start.index),
				range,
				pageRange(ref, range.end.index, end),
			);
		}),
	);
}

async function readParts(
	{ selection }: PdfSources,
	...ranges: [
		before: SelectedPage["range"],
		hidden: SelectedPage["range"],
		after: SelectedPage["range"],
	]
): Promise<ClozePageText> {
	const [before, hidden, after] = await Promise.all(
		ranges.map(range => selection.readTextInRange(range)),
	);
	return { before, hidden, after };
}

function textLength(pages: ClozePageText[]): number {
	return pages.reduce(
		(length, { before, hidden, after }) =>
			length + before.length + hidden.length + after.length,
		0,
	);
}
