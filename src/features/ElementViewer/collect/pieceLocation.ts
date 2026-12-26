import {
	$getRoot,
	$isDecoratorNode,
	$isElementNode,
	$isTextNode,
	ElementNode,
	LexicalNode,
	PointType,
	RangeSelection,
	TextNode,
} from "lexical";
import { $isClozeTokenNode } from "../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import { TextPieceSource } from "../utils/pendingSourceEdits";

/** Stands for an equation or image, which has no text of its own, so a piece can start, end or consist of one. */
const OBJECT_CHARACTER = "￼";
/** How much text on each side tells a piece from the same words elsewhere. */
const CONTEXT_LENGTH = 24;

interface Leaf {
	node: LexicalNode;
	start: number;
	end: number;
}

interface PieceText {
	text: string;
	leaves: Leaf[];
}

export interface PiecePoint {
	node: TextNode | ElementNode;
	offset: number;
	type: "text" | "element";
}

/** The split's text with a character per equation or image; unlike `buildOffsetMap`'s, the backend never sees it. */
export function $readPieceText(): PieceText {
	const leaves: Leaf[] = [];
	let text = "";
	const add = (node: LexicalNode, content: string) => {
		const start = text.length;
		text += content;
		leaves.push({ node, start, end: text.length });
	};
	const walk = (node: LexicalNode) => {
		// A cloze being asked counts as its text, so a piece is still found once the answer is shown.
		if ($isTextNode(node) || $isClozeTokenNode(node))
			add(node, node.getTextContent());
		else if ($isDecoratorNode(node)) add(node, OBJECT_CHARACTER);
		else if ($isElementNode(node)) {
			node.getChildren().forEach(walk);
			if (!node.isInline()) text += "\n";
		}
	};
	$getRoot().getChildren().forEach(walk);
	return { text, leaves };
}

/** Whether `node` comes before `point`, which sits between an element's children. */
function $isBeforePoint(node: LexicalNode, point: PointType) {
	const parent = point.getNode();
	const next = $isElementNode(parent)
		? parent.getChildAtIndex(point.offset)
		: null;
	if (!next) return node.isBefore(parent);
	return !node.is(next) && !next.isParentOf(node) && node.isBefore(next);
}

function $pointOffset(
	point: PointType,
	leaves: Leaf[],
	edge: "start" | "end",
): number | null {
	if (point.type === "text") {
		const leaf = leaves.find(({ node }) => node.getKey() === point.key);
		return leaf ? leaf.start + point.offset : null;
	}
	const before = leaves.filter(({ node }) => $isBeforePoint(node, point));
	const last = before[before.length - 1]?.end ?? 0;
	return edge === "end" ? last : (leaves[before.length]?.start ?? last);
}

const textBefore = (text: string, start: number) =>
	text.slice(Math.max(0, start - CONTEXT_LENGTH), start);
const textAfter = (text: string, end: number) =>
	text.slice(end, end + CONTEXT_LENGTH);

/** Where `selection` sits in split `seq`, to find it again with `$locatePiece`. */
export function $pieceSource(
	selection: RangeSelection,
	seq: number,
): TextPieceSource | null {
	const { text, leaves } = $readPieceText();
	const [first, last] = selection.isBackward()
		? [selection.focus, selection.anchor]
		: [selection.anchor, selection.focus];
	const from = $pointOffset(first, leaves, "start");
	const end = $pointOffset(last, leaves, "end");
	if (from === null || end === null) return null;
	const start = Math.min(from, end);
	return {
		kind: "text",
		seq,
		start,
		end,
		text: text.slice(start, end),
		before: textBefore(text, start),
		after: textAfter(text, end),
	};
}

/**
 * Where the piece's text starts now, as edits elsewhere in the split move it; `null` once it changed.
 * Away from its old place, the text on at least one side must match, else it's the same words elsewhere.
 */
export function findPieceStart(
	source: TextPieceSource,
	text: string,
): number | null {
	if (!source.text) return null;
	let best: { start: number; sides: number; distance: number } | null = null;
	for (
		let start = text.indexOf(source.text);
		start !== -1;
		start = text.indexOf(source.text, start + 1)
	) {
		const end = start + source.text.length;
		const sides =
			Number(textBefore(text, start) === source.before) +
			Number(textAfter(text, end) === source.after);
		const distance = Math.abs(start - source.start);
		if (sides === 0 && distance > 0) continue;
		if (
			!best ||
			sides > best.sides ||
			(sides === best.sides && distance < best.distance)
		)
			best = { start, sides, distance };
	}
	return best?.start ?? null;
}

function $leafPoint(
	{ node, start }: Leaf,
	offset: number,
	edge: "start" | "end",
): PiecePoint {
	if ($isTextNode(node))
		return { node, offset: Math.max(0, offset - start), type: "text" };
	return {
		node: node.getParentOrThrow(),
		offset: node.getIndexWithinParent() + (edge === "end" ? 1 : 0),
		type: "element",
	};
}

/** The points spanning `source` in the split, or `null` once the text there changed. */
export function $locatePiece(
	source: TextPieceSource,
	{ text, leaves }: PieceText,
): { anchor: PiecePoint; focus: PiecePoint } | null {
	const start = findPieceStart(source, text);
	if (start === null) return null;
	const end = start + source.text.length;
	const first = leaves.find(leaf => leaf.end > start);
	const reached = leaves.filter(leaf => leaf.start < end);
	const last = reached[reached.length - 1];
	if (!first || !last) return null;
	return {
		anchor: $leafPoint(first, start, "start"),
		focus: $leafPoint(last, Math.min(end, last.end), "end"),
	};
}
