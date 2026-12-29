import {
	$generateJSONFromSelectedNodes,
	$generateNodesFromSerializedNodes,
} from "@lexical/clipboard";
import { $dfs, $findMatchingParent } from "@lexical/utils";
import {
	$createRangeSelection,
	$getEditor,
	$getRoot,
	$insertNodes,
	$isDecoratorNode,
	$isElementNode,
	$isLineBreakNode,
	$isRootNode,
	$isTextNode,
	$setSelection,
	type LexicalNode,
} from "lexical";
import type { SerializedLexicalNodeTree } from "../../../components/Editor/lexicalJsonConversion";
import { $isHighlightNode } from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { hasWords } from "./hasWords";
import { EXTRACT_COLOR } from "./highlightColors";

/**
 * Cuts the text down to what a cloze needs around it: the shortest extract's highlight that all of the highlight
 * `clozeId` is inside, or else the blocks that one is in. Either has something around the cloze. Gives that extract, if any.
 */
export function $keepClozePassage(clozeId: string): string | null {
	const leaves = $dfs()
		.map(({ node }) => node)
		.filter(node => !$isElementNode(node) || node.isEmpty());
	const isHidden = leaves.map(leaf => $isInHighlight(leaf, clozeId));
	const first = isHidden.indexOf(true);
	const last = isHidden.lastIndexOf(true);
	if (first === -1) return null;

	const [shortest] = $extractIdsAround(leaves[first])
		.map(extractId => ({
			extractId,
			passage: $highlightedPassage(leaves, first, last, extractId) ?? [],
		}))
		.filter(({ passage }) => $hasContext(passage, clozeId))
		.sort((a, b) => $textSize(a.passage) - $textSize(b.passage));
	if (!shortest) {
		$keepBlocks(leaves, first, last, clozeId);
		return null;
	}
	$keepOnly(shortest.passage);
	return shortest.extractId;
}

/** Whether there's anything around the cloze, as a card that is only a blank can't be answered. */
function $hasContext(leaves: LexicalNode[], clozeId: string): boolean {
	return leaves.some(
		leaf =>
			!$isInHighlight(leaf, clozeId) &&
			// An image or equation, but not a divider.
			(($isDecoratorNode(leaf) && leaf.isInline()) ||
				hasWords(leaf.getTextContent())),
	);
}

function $textSize(leaves: LexicalNode[]): number {
	return leaves.reduce((size, leaf) => size + leaf.getTextContentSize(), 0);
}

function $isInHighlight(node: LexicalNode, id: string): boolean {
	return (
		$findMatchingParent(
			node,
			parent =>
				$isHighlightNode(parent) && parent.getHighlightId() === id,
		) !== null
	);
}

function $extractIdsAround(node: LexicalNode): string[] {
	return node
		.getParents()
		.filter($isHighlightNode)
		.filter(highlight => highlight.getColor() === EXTRACT_COLOR)
		.map(highlight => highlight.getHighlightId());
}

/** The run of leaves in the highlight `id` around `first` to `last`, `null` when one of those isn't in it. */
function $highlightedPassage(
	leaves: LexicalNode[],
	first: number,
	last: number,
	id: string,
): LexicalNode[] | null {
	const isOutside = (leaf: LexicalNode) =>
		$canBeHighlighted(leaf) && !$isInHighlight(leaf, id);
	if (leaves.slice(first, last + 1).some(isOutside)) return null;
	let start = first;
	for (let i = first - 1; i >= 0 && !isOutside(leaves[i]); i--)
		if ($isInHighlight(leaves[i], id)) start = i;
	let end = last;
	for (let i = last + 1; i < leaves.length && !isOutside(leaves[i]); i++)
		if ($isInHighlight(leaves[i], id)) end = i;
	return leaves.slice(start, end + 1);
}

/** A highlight passes over line breaks, empty blocks and those that are no text, such as a divider. */
function $canBeHighlighted(leaf: LexicalNode): boolean {
	return (
		!$isElementNode(leaf) &&
		!$isLineBreakNode(leaf) &&
		!($isDecoratorNode(leaf) && !leaf.isInline())
	);
}

/** Replaces the text with a copy of `leaves`, made as an extract's is. */
function $keepOnly(leaves: LexicalNode[]) {
	const selection = $createRangeSelection();
	const first = leaves[0];
	const last = leaves[leaves.length - 1];
	if ($isTextNode(first)) selection.anchor.set(first.getKey(), 0, "text");
	else
		selection.anchor.set(
			first.getParentOrThrow().getKey(),
			first.getIndexWithinParent(),
			"element",
		);
	if ($isTextNode(last))
		selection.focus.set(last.getKey(), last.getTextContentSize(), "text");
	else
		selection.focus.set(
			last.getParentOrThrow().getKey(),
			last.getIndexWithinParent() + 1,
			"element",
		);
	const { nodes } = $generateJSONFromSelectedNodes<SerializedLexicalNodeTree>(
		$getEditor(),
		selection,
	);
	$getRoot().clear();
	$insertNodes($generateNodesFromSerializedNodes(nodes));
	$setSelection(null);
}

/** Keeps the blocks the cloze is in, and those beside them when they hold nothing else. */
function $keepBlocks(
	leaves: LexicalNode[],
	first: number,
	last: number,
	clozeId: string,
) {
	const blocks = $getRoot().getChildren();
	let start = $blockIndex(leaves[first]);
	let end = $blockIndex(leaves[last]);
	const isKept = (index: number) => index >= start && index <= end;
	while (
		(start > 0 || end < blocks.length - 1) &&
		!$hasContext(
			leaves.filter(leaf => isKept($blockIndex(leaf))),
			clozeId,
		)
	) {
		start = Math.max(0, start - 1);
		end = Math.min(blocks.length - 1, end + 1);
	}
	blocks.forEach((block, index) => {
		if (!isKept(index)) block.remove();
	});
}

/** The place of the root's child holding `node`; `getTopLevelElement` would stop at a table's cell. */
function $blockIndex(node: LexicalNode): number {
	return $findMatchingParent(node, parent =>
		$isRootNode(parent.getParent()),
	)!.getIndexWithinParent();
}
