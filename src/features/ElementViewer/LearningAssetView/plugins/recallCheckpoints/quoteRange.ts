import { ReadingPosition } from "../../../../../types/elements/readingPosition";

const TYPOGRAPHIC: Record<string, string> = {
	"‘": "'",
	"’": "'",
	"‚": "'",
	"‛": "'",
	"′": "'",
	"“": '"',
	"”": '"',
	"„": '"',
	"‟": '"',
	"″": '"',
	"–": "-",
	"—": "-",
	"−": "-",
};

/** One character as `quote_locator.rs` compares it: typographic quotes and dashes plain, lowercased. */
function normalizeChar(char: string): string {
	const plain = TYPOGRAPHIC[char] ?? char;
	const lower = plain.toLowerCase();
	// Kept one to one, so every compared character maps back to a spot in the DOM.
	return lower.length === 1 ? lower : plain;
}

function normalize(text: string): string {
	return [...text]
		.map(normalizeChar)
		.join("")
		.split(/\s+/)
		.filter(Boolean)
		.join(" ");
}

/** The quote's longest part between ellipses, trimmed of the marks the AI may add around it, picked as
 * `quote_locator.rs`'s `longest_part` does: normalized first, then the last of the longest in bytes. */
function needleOf(quote: string): string {
	const utf8 = new TextEncoder();
	return normalize(quote)
		.replace(/…/g, "...")
		.split("...")
		.map(part => part.replace(/^[\s"'.,;:]+|[\s"'.,;:]+$/g, ""))
		.reduce(
			(longest, part) =>
				utf8.encode(part).length >= utf8.encode(longest).length
					? part
					: longest,
			"",
		);
}

interface Spot {
	node: Text;
	offset: number;
}

/** A range over `quote` in `root`'s text from `block` on, matched as `quote_locator.rs` locates it
 * (ignoring case, spacing, typographic quotes and dashes); `null` when it isn't there. */
export function quoteRange(
	root: HTMLElement,
	block: Element,
	quote: string,
): Range | null {
	const needle = needleOf(quote);
	if (!needle) return null;

	let text = "";
	const spots: Spot[] = [];
	let lastBlock: Node | null = null;
	let start = -1;
	// Starts at `block`, whose text nodes come right after it in document order.
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	walker.currentNode = block;
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const textNode = node as Text;
		const searchFrom = Math.max(0, text.length - needle.length + 1);
		let topBlock: Node = textNode;
		while (topBlock.parentNode && topBlock.parentNode !== root)
			topBlock = topBlock.parentNode;
		// Blocks are joined with a space, as the backend joins them.
		if (lastBlock && topBlock !== lastBlock && !text.endsWith(" ")) {
			text += " ";
			spots.push(spots[spots.length - 1]);
		}
		lastBlock = topBlock;
		const data = textNode.data;
		for (let offset = 0; offset < data.length; offset++) {
			const char = data[offset];
			if (/\s/.test(char)) {
				if (text === "" || text.endsWith(" ")) continue;
				text += " ";
			} else text += normalizeChar(char);
			spots.push({ node: textNode, offset });
		}
		// Only the text this node added can complete a match, so the search stays linear.
		start = text.indexOf(needle, searchFrom);
		if (start !== -1) break;
	}

	if (start === -1) return null;
	const first = spots[start];
	const last = spots[start + needle.length - 1];
	const range = document.createRange();
	range.setStart(first.node, first.offset);
	range.setEnd(last.node, last.offset + 1);
	return range;
}

/** The block a point's quote is searched from: its section's first block when the point is in that split, else 0. */
export function quoteSearchStart(
	sectionStart: ReadingPosition,
	position: ReadingPosition,
): number {
	return sectionStart.split === position.split ? sectionStart.block : 0;
}

/** The index of `root`'s block the quote starts in, from block `from` on, else from the first, as edits
 * move blocks after its feedback saved one; `null` when it isn't there anymore. */
export function quoteBlock(
	root: HTMLElement,
	quote: string,
	from: number,
): number | null {
	const blocks = [...root.children];
	const first = Math.min(from, blocks.length - 1);
	// From the first block again only if that's not where it just searched from.
	for (const start of first > 0 ? [blocks[first], blocks[0]] : [blocks[0]]) {
		if (!start) return null;
		const range = quoteRange(root, start, quote);
		if (!range) continue;
		let node: Node = range.startContainer;
		while (node.parentNode && node.parentNode !== root)
			node = node.parentNode;
		const index = blocks.indexOf(node as Element);
		return index === -1 ? null : index;
	}
	return null;
}

/** Selects the quote in the editor, so the reader can extract it or make a cloze as with any selection. */
export function selectQuote(root: HTMLElement, block: Element, quote: string) {
	const range = quoteRange(root, block, quote);
	const selection = window.getSelection();
	if (!range || !selection) return;
	// Lexical takes the selection, and its floating menu shows, only while the root is focused.
	root.focus({ preventScroll: true });
	selection.removeAllRanges();
	selection.addRange(range);
}
