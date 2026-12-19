import {
	$createTextNode,
	$getSelection,
	$isLineBreakNode,
	$isRangeSelection,
	$isTextNode,
	type ElementNode,
	type LexicalNode,
	type PointType,
	type TextNode,
} from "lexical";
import { $isHighlightNode } from "../HighlightPlugin/HighlightNode";
import {
	$createClozePartNode,
	$isClozePartNode,
	type ClozePart,
} from "./ClozePartNode";
import {
	CLOSE,
	type ClozeMatch,
	EMPTY_HINT,
	findClozes,
	findEscapes,
	HINT_SEPARATOR,
	isEmptyHint,
	OPAQUE,
} from "./clozeSyntax";

/** One child of a block, and where its text sits in the block's text. */
interface Run {
	node: LexicalNode;
	start: number;
	end: number;
	/** Whether the syntax is read in it: plain text, not code, an equation or another element. */
	readable: boolean;
}

interface Span {
	start: number;
	end: number;
}

interface PartSpan extends Span {
	part: ClozePart;
}

/** Text the syntax is read in: plain text and the marked runs of it, never code. */
export function $isSyntaxText(node: LexicalNode): node is TextNode {
	return (
		$isTextNode(node) &&
		(node.getType() === "text" || $isClozePartNode(node)) &&
		!node.hasFormat("code")
	);
}

/** The children with each highlight's taken out of it, as an extract's highlight may cover a cloze's syntax,
 * which is read through it. */
function $unwrapHighlights(children: LexicalNode[]): LexicalNode[] {
	return children.flatMap(child =>
		$isHighlightNode(child)
			? $unwrapHighlights(child.getChildren())
			: [child],
	);
}

/** A block's text, as the syntax is read in it, and where each child's sits in it. */
export function $blockText(block: ElementNode): { text: string; runs: Run[] } {
	let text = "";
	const runs: Run[] = [];
	for (const node of $unwrapHighlights(block.getChildren())) {
		const start = text.length;
		const readable = $isSyntaxText(node);
		if (readable) text += node.getTextContent();
		else if ($isLineBreakNode(node)) text += "\n";
		else
			text += $isTextNode(node)
				? OPAQUE.repeat(node.getTextContentSize())
				: OPAQUE;
		runs.push({ node, start, end: text.length, readable });
	}
	return { text, runs };
}

/** The parts of a cloze, in order. */
export function clozeSpans(match: ClozeMatch): PartSpan[] {
	const spans: PartSpan[] = [
		{ start: match.start, end: match.answerStart, part: "open" },
		{ start: match.answerStart, end: match.answerEnd, part: "answer" },
	];
	if (match.hint)
		spans.push(
			{
				start: match.answerEnd,
				end: match.hint.start,
				part: "separator",
			},
			{ ...match.hint, part: "hint" },
		);
	spans.push({
		start: match.end - CLOSE.length,
		end: match.end,
		part: "close",
	});
	return spans;
}

/** Splits the block's readable runs at the edges of `spans`, and calls `fn` with each piece and the span holding it. */
function $forEachPiece<S extends Span>(
	block: ElementNode,
	spans: S[],
	fn: (node: TextNode, span: S | undefined) => void,
) {
	const boundaries = spans.flatMap(span => [span.start, span.end]);
	for (const run of $blockText(block).runs) {
		if (!run.readable) continue;
		const node = run.node as TextNode;
		const inside = boundaries
			.filter(boundary => boundary > run.start && boundary < run.end)
			.map(boundary => boundary - run.start);
		let start = run.start;
		for (const piece of inside.length > 0
			? node.splitText(...inside)
			: [node]) {
			const end = start + piece.getTextContentSize();
			fn(
				piece,
				spans.find(span => start >= span.start && end <= span.end),
			);
			start = end;
		}
	}
}

/** The selection's anchor and focus that sit in `node`. */
function $pointsOn(node: TextNode): PointType[] {
	const selection = $getSelection();
	return $isRangeSelection(selection)
		? [selection.anchor, selection.focus].filter(
				point => point.key === node.getKey(),
			)
		: [];
}

/** Replaces `node`, keeping a caret or selection in it where it was. */
function $replaceKeepingSelection(node: TextNode, replacement: TextNode) {
	const points = $pointsOn(node);
	const offsets = points.map(point => point.offset);
	node.replace(replacement);
	points.forEach((point, index) =>
		point.set(replacement.getKey(), offsets[index], "text"),
	);
}

/** Marks `node` as `part` of a cloze, or as plain text when `null`. */
function $mark(node: TextNode, part: ClozePart | null) {
	const marked =
		part === null
			? !$isClozePartNode(node)
			: $isClozePartNode(node) && node.getPart() === part;
	if (marked) return;
	const replacement =
		part === null
			? $createTextNode(node.getTextContent())
			: $createClozePartNode(node.getTextContent(), part);
	replacement
		.setFormat(node.getFormat())
		.setStyle(node.getStyle())
		.setDetail(node.getDetail())
		.setMode(node.getMode());
	$replaceKeepingSelection(node, replacement);
}

/** Writes `text` at `offset` in the block's text, moving a caret after it along. */
function $insertInBlock(block: ElementNode, offset: number, text: string) {
	const run = $blockText(block).runs.find(
		run => run.readable && run.start <= offset && offset < run.end,
	);
	if (!run) return;
	const node = run.node as TextNode;
	const at = offset - run.start;
	const moved = $pointsOn(node).filter(point => point.offset > at);
	const offsets = moved.map(point => point.offset + text.length);
	node.spliceText(at, 0, text, false);
	moved.forEach((point, index) =>
		point.set(node.getKey(), offsets[index], "text"),
	);
}

/** Gives each cloze written without a hint, or whose hint was cleared, the `...` to type one over, as only a
 * hint can be typed in while the card is asked. */
function $fillHints(block: ElementNode) {
	const matches = findClozes($blockText(block).text).reverse();
	for (const match of matches) {
		if (!match.hint)
			$insertInBlock(
				block,
				match.end - CLOSE.length,
				HINT_SEPARATOR + EMPTY_HINT,
			);
		else if (match.hint.start === match.hint.end)
			$insertInBlock(block, match.hint.end, EMPTY_HINT);
	}
}

/** Marks each run of the block's syntax as its part of a cloze, and all else as plain text; with `fillHints`,
 * first gives every cloze a hint to type in. */
export function $markClozes(block: ElementNode, fillHints = false) {
	if (fillHints) $fillHints(block);
	const { text } = $blockText(block);
	// Escapes first, as one in a cloze is also in its part's span.
	const escapes = findEscapes(text).map((start): PartSpan => ({
		start,
		end: start + 1,
		part: "escape",
	}));
	const spans = [...escapes, ...findClozes(text).flatMap(clozeSpans)];
	$forEachPiece(block, spans, (node, span) =>
		$mark(node, span?.part ?? null),
	);
}

/** Takes out the `::...` of each cloze whose hint is still empty, as giving it one wasn't the user's edit. */
export function $dropEmptyHints(block: ElementNode) {
	const { text } = $blockText(block);
	const dropped = findClozes(text).flatMap(match =>
		match.hint && isEmptyHint(text.slice(match.hint.start, match.hint.end))
			? [{ start: match.answerEnd, end: match.hint.end }]
			: [],
	);
	if (dropped.length > 0)
		$forEachPiece(block, dropped, (node, span) => {
			if (span) node.remove();
		});
}

/** Where `point` is in its block's text. */
export function $offsetIn(block: ElementNode, point: PointType): number {
	const { runs } = $blockText(block);
	const node = point.getNode();
	// An element's point is before its child at `offset`, the block's or a highlight's runs being their text.
	if (node.is(block) || $isHighlightNode(node)) {
		const within = node.is(block)
			? runs
			: runs.filter(run => node.isParentOf(run.node));
		const child = (node as ElementNode).getChildAtIndex(point.offset);
		const at = child
			? within.find(
					run => run.node.is(child) || child.isParentOf(run.node),
				)
			: undefined;
		return at?.start ?? within[within.length - 1]?.end ?? 0;
	}
	const run = runs.find(
		run => run.node.is(node) || run.node.isParentOf(node),
	);
	if (!run) return 0;
	return run.node.is(node) && $isTextNode(node)
		? run.start + point.offset
		: run.start;
}
