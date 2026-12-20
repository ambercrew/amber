/** Where a `{{answer}}`, `{{answer::hint}}` or Anki's `{{c1::answer::hint}}` sits in a block's text. Mirrors
 * `find_clozes` in `cloze_syntax.rs`, so both sides read the same clozes. */
export interface ClozeMatch {
	start: number;
	end: number;
	answerStart: number;
	answerEnd: number;
	/** The hint's span, after its `::`, which may still be empty (`isEmptyHint`); `null` when it has no `::`. */
	hint: { start: number; end: number } | null;
}

const OPEN = "{{";
export const CLOSE = "}}";
export const HINT_SEPARATOR = "::";
/** Anki's cloze number, as in `{{c1::Paris}}`; a card hides all of its clozes together. */
const ANKI_NUMBER = /^c\d+::/;
/** What a hint not written yet holds, so it can be typed over; it stands for none, as a blank one does. */
export const EMPTY_HINT = "...";

export const isEmptyHint = (hint: string) => /^[\s.…]*$/.test(hint);

/** What a `\` makes plain text when it's before one: the syntax's characters and itself. */
const ESCAPABLE = new Set(["{", "}", ":", "\\"]);

/** Where each `\` escaping the character after it sits in `text`, read left to right, so `\\` escapes a `\`. */
export function findEscapes(text: string): number[] {
	const escapes: number[] = [];
	for (let index = 0; index < text.length - 1; index++) {
		if (text[index] === "\\" && ESCAPABLE.has(text[index + 1]))
			escapes.push(index++);
	}
	return escapes;
}

/** `text` with a `\` before each `\` that would escape, and before what `escaped` says must stay text. */
function escapeWhere(
	text: string,
	escaped: (text: string, index: number) => boolean,
): string {
	let result = "";
	for (let index = 0; index < text.length; index++) {
		const ch = text[index];
		const escapes = ch === "\\" && ESCAPABLE.has(text[index + 1] ?? "");
		if (escapes || escaped(text, index)) result += "\\";
		result += ch;
	}
	return result;
}

const inBracePair = (text: string, index: number) =>
	(text[index] === "{" || text[index] === "}") &&
	(text[index - 1] === text[index] || text[index + 1] === text[index]);

/** Text around a cloze written from elsewhere, its `{{` and `}}` kept as text (a template's `{{name}}`). */
export const escapeClozeText = (text: string) => escapeWhere(text, inBracePair);

/** A cloze's answer written from elsewhere: its braces and `::` kept as text, so `{{Vec::std}}` stays whole. */
export const escapeClozeAnswer = (text: string) =>
	escapeWhere(
		text,
		(text, index) =>
			text[index] === "{" ||
			text[index] === "}" ||
			(text[index] === ":" &&
				(text[index - 1] === ":" || text[index + 1] === ":")),
	);

/** Stands for what isn't plain text (an equation, code), so no syntax starts or ends inside it. */
export const OPAQUE = "￼";

/** Whether a brace after `before` opens an argument in an equation being typed. A `$` alone doesn't tell, as it may be a price. */
const isTexArgument = (before: string) =>
	/(?:[\^_}]|\\[a-z]+)$/i.test(before) && before.split("$").length % 2 === 0;

const hasBalancedBraces = (text: string) =>
	text.split("{").length === text.split("}").length;

/** The clozes in a block's text, in order and apart. */
export function findClozes(written: string): ClozeMatch[] {
	// What's escaped holds no syntax, so it's read as what stands for that, keeping every offset.
	const chars = written.split("");
	for (const escape of findEscapes(written)) chars[escape + 1] = OPAQUE;
	const text = chars.join("");
	const matches: ClozeMatch[] = [];
	let open = text.indexOf(OPEN);
	while (open !== -1) {
		const match = isTexArgument(text.slice(0, open))
			? null
			: clozeFrom(text, open);
		if (match) matches.push(match);
		open = text.indexOf(OPEN, match ? match.end : open + 1);
	}
	return matches;
}

/** The cloze whose `{{` is at `open`, closed by the first `}}` leaving its braces paired. */
function clozeFrom(text: string, open: number): ClozeMatch | null {
	const contentStart = open + OPEN.length;
	for (
		let close = text.indexOf(CLOSE, contentStart);
		close !== -1;
		close = text.indexOf(CLOSE, close + 1)
	) {
		const content = text.slice(contentStart, close);
		if (!hasBalancedBraces(content)) {
			// A later `{{` opens a cloze of its own, as typing one inside another means.
			if (content.includes(OPEN)) return null;
			continue;
		}
		const number = ANKI_NUMBER.exec(content)?.[0].length ?? 0;
		const answerStart = contentStart + number;
		const body = text.slice(answerStart, close);
		if (!body.trim()) return null;
		const separator = body.lastIndexOf(HINT_SEPARATOR);
		const hasHint = separator > 0 && body.slice(0, separator).trim() !== "";
		return {
			start: open,
			end: close + CLOSE.length,
			answerStart,
			answerEnd: hasHint ? answerStart + separator : close,
			hint: hasHint
				? {
						start: answerStart + separator + HINT_SEPARATOR.length,
						end: close,
					}
				: null,
		};
	}
	return null;
}
