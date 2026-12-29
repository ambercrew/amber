import { hasWords } from "../../utils/hasWords";
import type { ClozePageText } from "./pdfFloatingMenuContent";

interface Span {
	start: number;
	end: number;
}

// Initials ("J.", "U.S.") and abbreviations a capital or number often follows, which the browser ends a sentence at.
const ABBREVIATION_END =
	/(?:^|[\s([])(?:(?:\p{Lu}\.)+|(?:Dr|Mr|Mrs|Ms|Prof|St|Jr|Sr|al|[Ff]igs?|[Ee]qs?|[Rr]efs?|[Cc]h|[Ss]ec|[Vv]ol|Nos?|pp?|vs|cf|ca|approx|e\.g|i\.e)\.)\s*$/u;

/**
 * Cuts consecutive pages down to the sentences the hidden part is in, and those beside them when they hold nothing
 * else. A page without a hidden part has its text in `before`.
 */
export function sentenceAround(pages: ClozePageText[]): ClozePageText[] {
	const cleaned = pages.map(withoutPageNumbers);
	const texts = cleaned.map(
		({ before, hidden, after }) => before + hidden + after,
	);
	const starts: number[] = [];
	let length = 0;
	for (const text of texts) {
		starts.push(length);
		length += text.length + 1;
	}
	const hiddenSpans = cleaned.flatMap(({ before, hidden }, index) => {
		if (!hidden.trim()) return [];
		const start = starts[index] + before.length;
		return [
			{
				start: start + hidden.length - hidden.trimStart().length,
				end: start + hidden.trimEnd().length,
			},
		];
	});
	if (hiddenSpans.length === 0) return [];

	const sentences = splitSentences(texts.join(" "));
	const hiddenEnd = hiddenSpans[hiddenSpans.length - 1].end;
	let first = sentences.findIndex(({ end }) => end > hiddenSpans[0].start);
	let last = sentences.findIndex(({ end }) => end >= hiddenEnd);
	for (;;) {
		const span = {
			start: sentences[first].start,
			end: sentences[last].end,
		};
		const passage = cleaned
			.map((page, index) => cutPage(page, starts[index], span))
			.filter(({ before, hidden, after }) =>
				(before + hidden + after).trim(),
			);
		const isWhole = first === 0 && last === sentences.length - 1;
		if (isWhole || passage.some(hasContext)) return passage;
		first = Math.max(0, first - 1);
		last = Math.min(sentences.length - 1, last + 1);
	}
}

/** Whether there's anything around the hidden part, as a card that is only a blank can't be answered. */
export function hasContext({ before, after }: ClozePageText): boolean {
	return hasWords(before) || hasWords(after);
}

/** Leaves out a page number alone on the page's first or last line, as it would sit in a sentence that goes over the page. */
function withoutPageNumbers(page: ClozePageText): ClozePageText {
	const before = page.before.replace(/^\s*\d+\s*[\r\n]/, "");
	return page.hidden
		? { ...page, before, after: page.after.replace(/[\r\n]\s*\d+\s*$/, "") }
		: { ...page, before: before.replace(/[\r\n]\s*\d+\s*$/, "") };
}

function splitSentences(text: string): Span[] {
	const sentences: Span[] = [];
	let afterAbbreviation = false;
	// A PDF breaks its lines anywhere, but a line break would end the sentence here.
	for (const { index, segment } of new Intl.Segmenter(undefined, {
		granularity: "sentence",
	}).segment(text.replace(/[\r\n]/g, " "))) {
		const end = index + segment.length;
		if (afterAbbreviation) sentences[sentences.length - 1].end = end;
		else sentences.push({ start: index, end });
		afterAbbreviation = ABBREVIATION_END.test(segment);
	}
	return sentences;
}

/** The part of a page in `span`, its text starting at `pageStart`; the hidden part always stays whole. */
function cutPage(
	{ before, hidden, after }: ClozePageText,
	pageStart: number,
	span: Span,
): ClozePageText {
	const start = Math.max(0, span.start - pageStart);
	const end = Math.max(0, span.end - pageStart);
	const hiddenEnd = before.length + hidden.length;
	const text = before.slice(start, end);
	return {
		before: hidden ? text.trimStart() : text.trim(),
		hidden,
		after: after
			.slice(Math.max(0, start - hiddenEnd), Math.max(0, end - hiddenEnd))
			.trimEnd(),
	};
}
