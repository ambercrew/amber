import { $dfs, $findMatchingParent } from "@lexical/utils";
import {
	$getState,
	$isElementNode,
	$isRootNode,
	$isRootOrShadowRoot,
	$setState,
	createState,
	type DOMConversionMap,
	type LexicalEditor,
	type LexicalNode,
} from "lexical";
import { ANCHOR_ATTRIBUTE, ANCHOR_TAG_NAME } from "./anchorConstants";

/** The targets of imported in-document links (`#…`) that land on a block, saved as `"$": {"anchors": […]}`. */
export const anchorsState = createState("anchors", {
	parse: (value): readonly string[] =>
		Array.isArray(value)
			? value.filter((item): item is string => typeof item === "string")
			: [],
	isEqual: (a, b) =>
		a.length === b.length && a.every((item, i) => item === b[i]),
});

/** The target of an in-document link (`#methods` → `methods`), or `null` for any other URL. */
export function anchorOfLink(url: string): string | null {
	return url.startsWith("#") && url.length > 1 ? url.slice(1) : null;
}

/** Marks the first node made from an `ANCHOR_TAG_NAME` wrapper; `$liftAnchorsToBlocks` then moves it to its block. */
export const anchorImportConversions: DOMConversionMap = {
	[ANCHOR_TAG_NAME]: () => ({
		conversion: element => {
			const anchor = element.getAttribute(ANCHOR_ATTRIBUTE);
			return {
				node: null,
				after: nodes => {
					if (anchor && nodes[0]) $addAnchors(nodes[0], [anchor]);
					return nodes;
				},
			};
		},
		priority: 4,
	}),
};

/** Moves anchors marked on inline nodes during import onto their nearest block, the unit a link lands on. */
export function $liftAnchorsToBlocks(): void {
	for (const { node } of $dfs()) {
		const anchors = $getState(node, anchorsState);
		if (anchors.length === 0 || $isAnchorBlock(node)) continue;
		$setState(node, anchorsState, []);
		const block = $findMatchingParent(node, $isAnchorBlock);
		if (block) $addAnchors(block, anchors);
	}
}

/** The block anchored as `anchor`, or `null` when there's none. */
export function $findAnchoredBlock(anchor: string): LexicalNode | null {
	for (const { node } of $dfs()) {
		if ($getState(node, anchorsState).includes(anchor)) return node;
	}
	return null;
}

/** The index among the root's children of the block holding `node`, the `block` of a reading position. */
export function $topLevelIndexOf(node: LexicalNode): number | null {
	const topLevel = $findMatchingParent(node, n => $isRootNode(n.getParent()));
	return topLevel ? topLevel.getIndexWithinParent() : null;
}

/** Scrolls this editor to the block anchored as `anchor`, if it holds one. */
export function scrollToAnchor(editor: LexicalEditor, anchor: string): void {
	const key = editor.read(() => $findAnchoredBlock(anchor)?.getKey());
	if (key === undefined) return;
	editor
		.getElementByKey(key)
		?.scrollIntoView({ block: "start", behavior: "smooth" });
}

function $isAnchorBlock(node: LexicalNode): boolean {
	return (
		$isElementNode(node) && !node.isInline() && !$isRootOrShadowRoot(node)
	);
}

function $addAnchors(node: LexicalNode, anchors: readonly string[]): void {
	$setState(node, anchorsState, previous => [
		...previous,
		...anchors.filter(anchor => !previous.includes(anchor)),
	]);
}
