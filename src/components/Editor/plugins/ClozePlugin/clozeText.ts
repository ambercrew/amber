import {
	$copyNode,
	$createTextNode,
	$getRoot,
	$getSelection,
	$isElementNode,
	$isLineBreakNode,
	$isRangeSelection,
	$isRootNode,
	$isTextNode,
	type ElementNode,
	type LexicalNode,
	type PointType,
	type TextNode,
} from "lexical";
import { $isCodeNode } from "@lexical/code-core";
import { $isLinkNode } from "@lexical/link";
import { $dfs } from "@lexical/utils";
import { $isHighlightNode } from "../HighlightPlugin/HighlightNode";
import {
	$createClozePartNode,
	$isClozePartNode,
	type ClozePart,
} from "./ClozePartNode";
import {
	$createClozeTokenNode,
	$isSelectionIn,
	$serializeTree,
} from "./ClozeTokenNode";
import {
	CLOSE,
	type ClozeMatch,
	findClozes,
	findEscapes,
	HINT_SEPARATOR,
	OPAQUE,
	OPEN,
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

/** The block `node` is a line of. */
export function $blockOf(node: LexicalNode): ElementNode | null {
	let current: LexicalNode | null = node.getParent();
	while (current && $isElementNode(current) && current.isInline())
		current = current.getParent();
	return $isElementNode(current) ? current : null;
}

/** Every line of text in the editor, lists' items and tables' paragraphs included: the blocks holding inline
 * content, which `$blockOf` gives for their text. */
export function $textBlocks(): ElementNode[] {
	return $dfs($getRoot())
		.map(({ node }) => node)
		.filter(
			(node): node is ElementNode =>
				$isElementNode(node) &&
				!$isRootNode(node) &&
				!node.isInline() &&
				node
					.getChildren()
					.every(child => !$isElementNode(child) || child.isInline()),
		);
}

/** Text the syntax is read in: plain text and the marked runs of it, never code. */
export function $isSyntaxText(node: LexicalNode): node is TextNode {
	return (
		$isTextNode(node) &&
		(node.getType() === "text" || $isClozePartNode(node)) &&
		!node.hasFormat("code")
	);
}

/** An element whose text is the block's own: an extract's highlight or a link, which may cover a cloze's syntax. */
const $isReadThrough = (node: LexicalNode): node is ElementNode =>
	$isHighlightNode(node) || $isLinkNode(node);

/** The children with those of each highlight and link in its place. */
function $flatten(children: LexicalNode[]): LexicalNode[] {
	return children.flatMap(child =>
		$isReadThrough(child) ? $flatten(child.getChildren()) : [child],
	);
}

/** A block's text, as the syntax is read in it, and where each child's sits in it. */
export function $blockText(block: ElementNode): { text: string; runs: Run[] } {
	let text = "";
	const runs: Run[] = [];
	for (const node of $flatten(block.getChildren())) {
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
	const openEnd = match.start + OPEN.length;
	const spans: PartSpan[] = [
		{ start: match.start, end: openEnd, part: "open" },
		{ start: match.answerStart, end: match.answerEnd, part: "answer" },
	];
	// An Anki number shows only where the cloze is edited, as its `::` does.
	if (openEnd < match.answerStart)
		spans.push({
			start: openEnd,
			end: match.answerStart,
			part: "separator",
		});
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
	fn?: (node: TextNode, span: S | undefined) => void,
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
			fn?.(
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

/** Marks each run of the block's syntax as its part of a cloze, and all else as plain text. */
export function $markClozes(block: ElementNode) {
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

/** Leaves each cloze's answer alone in the text, without its braces and hint, and escaped text as it reads.
 * Code is kept as it is, as its braces are its own. */
export function $unwrapClozes() {
	for (const block of $textBlocks()) {
		if ($isCodeNode(block)) continue;
		$markClozes(block);
		// What's in a hint but isn't text, such as an equation, has no part of its own.
		let inHint = false;
		for (const { node } of $blockText(block).runs) {
			const part = $isClozePartNode(node) ? node.getPart() : null;
			// An Anki number is a separator too, before the answer.
			if (part === "separator")
				inHint = node.getTextContent().startsWith(HINT_SEPARATOR);
			else if (part === "close") inHint = false;
			if (inHint || (part && part !== "answer")) node.remove();
			else if ($isClozePartNode(node)) $mark(node, null);
		}
	}
}

/** Splits `node`'s ancestors up to `container` so it starts one of its children, which it returns. */
function $startChildAt(node: LexicalNode, container: ElementNode): LexicalNode {
	let current = node;
	for (
		let parent = current.getParentOrThrow();
		!parent.is(container);
		parent = current.getParentOrThrow()
	) {
		if (!current.getPreviousSibling()) {
			current = parent;
			continue;
		}
		const rest = $copyNode(parent);
		parent.insertAfter(rest);
		rest.append(current, ...current.getNextSiblings());
		current = rest;
	}
	return current;
}

/** Replaces a cloze with a token holding it, keeping a caret in it after it. */
function $tokenize(block: ElementNode, match: ClozeMatch) {
	$forEachPiece(block, [
		{ start: match.start, end: match.answerEnd },
		{ start: match.answerEnd, end: match.end },
	]);
	const { runs } = $blockText(block);
	const inside = runs.filter(
		run => run.start >= match.start && run.end <= match.end,
	);
	const first = inside[0].node;
	const hint = inside.find(run => run.start === match.answerEnd)!.node;
	const next = runs[runs.indexOf(inside[inside.length - 1]) + 1]?.node;

	// A highlight or link may start or end in the cloze, and is then split there.
	const parent = first.getParentOrThrow();
	const container = inside.every(run => parent.is(run.node.getParent()))
		? parent
		: block;
	const after =
		next && container.isParentOf(next)
			? $startChildAt(next, container)
			: null;
	const hintStart = $startChildAt(hint, container);
	const nodes = [$startChildAt(first, container)];
	for (
		let node = nodes[0].getNextSibling();
		node && !node.is(after);
		node = node.getNextSibling()
	)
		nodes.push(node);

	const hintIndex = nodes.findIndex(node => node.is(hintStart));
	const token = $createClozeTokenNode(
		nodes.slice(0, hintIndex).map($serializeTree),
		nodes.slice(hintIndex).map($serializeTree),
	);
	const hadCaret = $isSelectionIn(nodes);
	nodes[0].insertBefore(token);
	nodes.forEach(node => node.remove());
	if (hadCaret) token.selectNext(0, 0);
}

/** Turns each of the block's clozes into a token. */
export function $tokenizeClozes(block: ElementNode) {
	// One at a time, as each moves the ones after it.
	for (;;) {
		const matches = findClozes($blockText(block).text);
		if (matches.length === 0) return;
		$tokenize(block, matches[0]);
	}
}

/** Where `point` is in its block's text. */
export function $offsetIn(block: ElementNode, point: PointType): number {
	const { runs } = $blockText(block);
	const node = point.getNode();
	// An element's point is before its child at `offset`, the block's, highlight's or link's runs being their text.
	if (node.is(block) || $isReadThrough(node)) {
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
