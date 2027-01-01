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

export const OPEN = "{{";
export const CLOSE = "}}";
export const HINT_SEPARATOR = "::";
/** Anki's cloze number, as in `{{c1::Paris}}`; a card hides all of its clozes together. */
const ANKI_NUMBER = /^c\d+::/;
/** What stands for a hint that isn't there; written, it still counts as none, as a blank one does. */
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

/** `text` as read, without the `\`s escaping what follows them. */
export function unescapeCloze(text: string): string {
	const escapes = new Set(findEscapes(text));
	return [...text.split("")]
		.filter((_, index) => !escapes.has(index))
		.join("");
}

/** `text` from `start` to `end`, with a `\` before each `\` that would escape, and before what `escaped` says must
 * stay text. What's around it counts too, as a brace pair may be written over two runs. */
function escapeWhere(
	text: string,
	escaped: (text: string, index: number) => boolean,
	start = 0,
	end = text.length,
): string {
	let result = "";
	for (let index = start; index < end; index++) {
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
export const escapeClozeText = (text: string, start?: number, end?: number) =>
	escapeWhere(text, inBracePair, start, end);

/** A cloze's answer written from elsewhere: its braces and `::` kept as text, so `{{Vec::std}}` stays whole. */
export const escapeClozeAnswer = (text: string, start?: number, end?: number) =>
	escapeWhere(
		text,
		(text, index) =>
			text[index] === "{" ||
			text[index] === "}" ||
			(text[index] === ":" &&
				(text[index - 1] === ":" || text[index + 1] === ":")),
		start,
		end,
	);

/** A cloze's hint written from elsewhere: as an answer's text, and so it doesn't join the `::` before it or escape
 * the `}}` after it. */
export const escapeClozeHint = (text: string) =>
	escapeClozeAnswer(text).replace(/^:/, "\\:") +
	(text.endsWith("\\") ? "\\" : "");

/** Whether a code block's text holds clozes, or braces escaped not to be one. Otherwise its backslashes are all its
 * own, as in a regex. Escaping the text doesn't change it. */
export const codeHoldsSyntax = (code: string) => /\{\\*\{/.test(code);

/** Stands for what isn't plain text (an equation, code), so no syntax starts or ends inside it. */
export const OPAQUE = "￼";

/** Whether a brace after `before` opens an argument in an equation being typed. A `$` alone doesn't tell, as it may be a price. */
const isTexArgument = (before: string) =>
	/(?:[\^_}]|\\[a-z]+)$/i.test(before) && before.split("$").length % 2 === 0;

const hasBalancedBraces = (text: string) =>
	text.split("{").length === text.split("}").length;

/** The clozes in a block's text, in order and apart. In code a `$` is its own, so no equation is being typed there. */
export function findClozes(written: string, inCode = false): ClozeMatch[] {
	// What's escaped holds no syntax, so it's read as what stands for that, keeping every offset.
	const chars = written.split("");
	for (const escape of findEscapes(written)) chars[escape + 1] = OPAQUE;
	const text = chars.join("");
	const matches: ClozeMatch[] = [];
	let open = text.indexOf(OPEN);
	while (open !== -1) {
		const match =
			!inCode && isTexArgument(text.slice(0, open))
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
