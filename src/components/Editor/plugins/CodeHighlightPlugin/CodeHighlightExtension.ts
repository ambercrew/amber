import {
	$createCodeHighlightNode,
	$isCodeHighlightNode,
	$isCodeNode,
	CodeHighlightNode,
	CodeNode,
	DEFAULT_CODE_LANGUAGE,
} from "@lexical/code-core";
import {
	CodeShikiExtension,
	isCodeLanguageLoaded,
	loadCodeLanguage,
	loadCodeTheme,
	ShikiTokenizer,
} from "@lexical/code-shiki";
import {
	$createTextNode,
	$findMatchingParent,
	$getNodeByKey,
	$getSelection,
	$isElementNode,
	$isLineBreakNode,
	$isRangeSelection,
	$isTabNode,
	$isTextNode,
	$onUpdate,
	configExtension,
	defineExtension,
	type ElementNode,
	HISTORIC_TAG,
	HISTORY_MERGE_TAG,
	type LexicalEditor,
	type LexicalNode,
	mergeRegister,
	type NodeKey,
	type PointType,
	safeCast,
	SKIP_DOM_SELECTION_TAG,
	SKIP_SCROLL_INTO_VIEW_TAG,
	TextNode,
} from "lexical";
import { ClozeHiddenNode } from "../ClozePlugin/ClozeHiddenNode";
import { trackCodeNearView } from "./trackCodeNearView";

// Upstream's Shiki highlighter swaps a code block's children for flat tokens,
// dropping highlight marks; this one keeps inline wrappers and cloze nodes.

interface Leaf {
	node: LexicalNode;
	/** Inline elements between the leaf and the code node, outermost first. */
	wrappers: ElementNode[];
	/** The wrappers' keys, joined, to compare leaves' placement cheaply. */
	path: string;
}

/** Leaves re-tokenizing must not replace, e.g. a cloze's hidden text. */
function $isKeptLeaf(node: LexicalNode): boolean {
	return !(
		$isCodeHighlightNode(node) ||
		$isLineBreakNode(node) ||
		$isTabNode(node) ||
		($isTextNode(node) && node.getType() === "text")
	);
}

function $collectLeaves(
	parent: ElementNode,
	wrappers: ElementNode[] = [],
	path = "",
): Leaf[] {
	return parent.getChildren().flatMap((child): Leaf[] => {
		if (!$isElementNode(child)) return [{ node: child, wrappers, path }];
		return $collectLeaves(
			child,
			[...wrappers, child],
			`${path}/${child.getKey()}`,
		);
	});
}

function $signature({ node, path }: Leaf): string {
	if ($isKeptLeaf(node)) return `${path}:${node.getKey()}`;
	const type = $isCodeHighlightNode(node) ? node.getHighlightType() : "";
	const style = $isTextNode(node) ? node.getStyle() : "";
	return `${path}:${node.getType()}|${type}|${style}|${node.getTextContent()}`;
}

/** Splits the flat tokens along the current wrapper and kept-leaf boundaries. */
function $distributeTokens(current: Leaf[], tokens: LexicalNode[]): Leaf[] {
	const queue = [...tokens];
	const next: Leaf[] = [];
	// A null `at` drops the taken tokens.
	const $take = (count: number, at: Omit<Leaf, "node"> | null) => {
		for (let left = count; left > 0 && queue.length > 0;) {
			let token = queue.shift()!;
			const whole = token;
			if (
				$isCodeHighlightNode(whole) &&
				whole.getTextContentSize() > left
			) {
				const text = whole.getTextContent();
				const $piece = (part: string) =>
					$createCodeHighlightNode(
						part,
						whole.getHighlightType(),
					).setStyle(whole.getStyle());
				queue.unshift($piece(text.slice(left)));
				token = $piece(text.slice(0, left));
			}
			if (at) next.push({ ...at, node: token });
			left -= token.getTextContentSize();
		}
	};

	for (let i = 0; i < current.length;) {
		const leaf = current[i];
		if ($isKeptLeaf(leaf.node)) {
			next.push(current[i++]);
			$take(leaf.node.getTextContentSize(), null);
			continue;
		}
		let size = 0;
		for (
			;
			i < current.length &&
			!$isKeptLeaf(current[i].node) &&
			current[i].path === leaf.path;
			i++
		) {
			size += current[i].node.getTextContentSize();
		}
		$take(size, leaf);
	}
	$take(Infinity, { wrappers: [], path: "" });
	return next;
}

function $codeOffset(code: CodeNode, point: PointType): number | null {
	let node = point.getNode();
	if (!code.is(node) && !code.isParentOf(node)) return null;
	let offset = $isElementNode(node)
		? node
				.getChildren()
				.slice(0, point.offset)
				.reduce((sum, child) => sum + child.getTextContentSize(), 0)
		: point.offset;
	for (; !code.is(node); node = node.getParentOrThrow()) {
		for (const sibling of node.getPreviousSiblings()) {
			offset += sibling.getTextContentSize();
		}
	}
	return offset;
}

function $restorePoint(
	point: PointType,
	code: CodeNode,
	leaves: Leaf[],
	offset: number,
) {
	let left = offset;
	for (const { node } of leaves) {
		const size = node.getTextContentSize();
		// A caret on a kept leaf's edge goes beside it, so typing doesn't extend it.
		const inside = $isKeptLeaf(node)
			? left > 0 && left < size
			: left <= size;
		if ($isTextNode(node) && inside) {
			point.set(node.getKey(), left, "text");
			return;
		}
		if (left === 0) {
			point.set(
				node.getParentOrThrow().getKey(),
				node.getIndexWithinParent(),
				"element",
			);
			return;
		}
		left -= size;
	}
	point.set(code.getKey(), code.getChildrenSize(), "element");
}

function $prepend(parent: ElementNode, node: LexicalNode) {
	const first = parent.getFirstChild();
	if (first) first.insertBefore(node);
	else parent.append(node);
}

/** Replaces only the leaves that changed, like upstream's getDiffRange. */
function $splice(code: CodeNode, current: Leaf[], next: Leaf[]) {
	const sameAt = (i: number, j: number) =>
		$signature(current[i]) === $signature(next[j]);
	const shortest = Math.min(current.length, next.length);
	let from = 0;
	while (from < shortest && sameAt(from, from)) from++;
	let trailing = 0;
	while (
		trailing < shortest - from &&
		sameAt(current.length - 1 - trailing, next.length - 1 - trailing)
	) {
		trailing++;
	}
	const removed = current.slice(from, current.length - trailing);
	const inserted = next.slice(from, next.length - trailing);
	if (removed.length === 0 && inserted.length === 0) return;

	const selection = $getSelection();
	const points = $isRangeSelection(selection)
		? [selection.anchor, selection.focus].map(point => ({
				point,
				key: point.key,
				offset: point.offset,
				type: point.type,
				codeOffset: $codeOffset(code, point),
			}))
		: [];

	// Wrappers stay attached so the inserted leaves can go back into them.
	for (const { node } of removed) node.remove(true);
	let previous: Leaf | undefined = current[from - 1];
	for (const leaf of inserted) {
		const { node, wrappers } = leaf;
		let depth = 0;
		while (
			previous &&
			depth < previous.wrappers.length &&
			depth < wrappers.length &&
			previous.wrappers[depth].is(wrappers[depth])
		) {
			depth++;
		}
		if (previous && depth === wrappers.length) {
			(previous.wrappers[depth] ?? previous.node).insertAfter(node);
		} else {
			$prepend(wrappers[wrappers.length - 1] ?? code, node);
		}
		previous = leaf;
	}

	const leaves = [
		...current.slice(0, from),
		...inserted,
		...current.slice(current.length - trailing),
	];
	for (const { point, key, offset, type, codeOffset } of points) {
		if (type === "text" && $getNodeByKey(key)?.isAttached()) {
			point.set(key, offset, type);
		} else if (codeOffset !== null) {
			$restorePoint(point, code, leaves, codeOffset);
		}
	}
}

// In-flight theme and language loads, shared by every editor: each Shiki load recompiles its grammar.
const loads = new Map<string, Promise<unknown>>();

/** Re-runs the highlighting of the code blocks `keys`, without it counting as an edit or moving the page or the focus. */
function highlightAgain(editor: LexicalEditor, keys: Iterable<NodeKey>) {
	const root = editor.getRootElement();
	const focused = !!root && root === root.ownerDocument.activeElement;
	editor.update(
		() => {
			for (const key of keys) {
				const node = $getNodeByKey(key);
				if ($isCodeNode(node)) node.markDirty();
			}
		},
		{
			tag: [
				HISTORY_MERGE_TAG,
				SKIP_SCROLL_INTO_VIEW_TAG,
				// Restoring the caret also moves the focus to it, e.g. out of the find bar while typing there.
				...(focused ? [] : [SKIP_DOM_SELECTION_TAG]),
			],
		},
	);
}

interface Loading {
	editor: LexicalEditor;
	/** Code blocks waiting on each load, re-highlighted together by one update once it's done. */
	waiting: Map<string, Set<NodeKey>>;
}

/** Queues `key` behind the load of `id`, started once by `start`; `false` when it's loaded or can't be. */
function awaitLoad(
	{ editor, waiting }: Loading,
	id: string,
	start: () => Promise<unknown> | undefined,
	key: NodeKey,
): boolean {
	const queued = waiting.get(id);
	if (queued) {
		queued.add(key);
		return true;
	}
	let loading = loads.get(id);
	if (!loading) {
		loading = start();
		if (!loading) return false;
		const settled = () => loads.delete(id);
		loading.then(settled, settled);
		loads.set(id, loading);
	}
	const keys = new Set([key]);
	waiting.set(id, keys);
	// A failed load leaves its blocks plain, as before.
	loading.then(
		() => {
			waiting.delete(id);
			highlightAgain(editor, keys);
		},
		() => waiting.delete(id),
	);
	return true;
}

function $highlight(
	loading: Loading,
	theme: string,
	highlighting: Set<NodeKey>,
	$isDue: (code: CodeNode) => boolean,
	code: CodeNode,
) {
	const key = code.getKey();
	// Once per block per update: every text node in it runs this transform, even while loading.
	if (highlighting.has(key)) return;
	if (highlighting.size === 0) $onUpdate(() => highlighting.clear());
	highlighting.add(key);
	if (!$isDue(code)) return;

	const language = code.getLanguage() ?? DEFAULT_CODE_LANGUAGE;
	if (code.getLanguage() !== language) code.setLanguage(language);
	if (code.getTheme() !== theme) code.setTheme(theme);
	const supported = isCodeLanguageLoaded(language);
	if (code.getIsSyntaxHighlightSupported() !== supported) {
		code.setIsSyntaxHighlightSupported(supported);
	}
	// Unknown languages stay plain.
	const loadingTheme = awaitLoad(
		loading,
		`theme:${theme}`,
		() => loadCodeTheme(theme),
		key,
	);
	const loadingLanguage = awaitLoad(
		loading,
		`language:${language}`,
		() => loadCodeLanguage(language),
		key,
	);
	if (loadingTheme || loadingLanguage || !supported) return;

	const current = $collectLeaves(code);
	$splice(
		code,
		current,
		$distributeTokens(current, ShikiTokenizer.$tokenize(code, language)),
	);
}

// What an editor highlights at once, so a short text's code never shows plain first: a few ms' worth.
const EAGER_CODE_LENGTH = 2000;

/** Puts off highlighting until a code block nears the view, once the editor's first `EAGER_CODE_LENGTH` characters are. */
function registerLazyHighlighting(editor: LexicalEditor) {
	const due = new Set<NodeKey>();
	let eagerLeft = EAGER_CODE_LENGTH;
	const $isDue = (code: CodeNode) => {
		const key = code.getKey();
		if (due.has(key)) return true;
		const size = code.getTextContentSize();
		if (size > eagerLeft) return false;
		eagerLeft -= size;
		due.add(key);
		return true;
	};
	const unregister = mergeRegister(
		trackCodeNearView(editor, keys => {
			const added = keys.filter(key => !due.has(key));
			for (const key of added) due.add(key);
			if (added.length > 0) highlightAgain(editor, added);
		}),
		// Undoing can bring back a block as it was before it neared the view; highlighting gives it its style.
		editor.registerUpdateListener(({ editorState, tags }) => {
			if (!tags.has(HISTORIC_TAG)) return;
			const plain = editorState.read(() =>
				[...due].filter(key => {
					const node = $getNodeByKey(key);
					return $isCodeNode(node) && node.getStyle() === "";
				}),
			);
			if (plain.length > 0) highlightAgain(editor, plain);
		}),
	);
	return { $isDue, unregister };
}

/** Shiki syntax highlighting that leaves highlight marks in code blocks intact. */
export const CodeHighlightExtension = defineExtension({
	name: "amber/code-highlight",
	// The headless converter disables it: the editor re-highlights every code block once loaded.
	config: safeCast<{
		theme: string;
		disabled: boolean;
		/** Whether to leave code far from the view plain until it's scrolled near, as highlighting it all is slow. */
		lazy: boolean;
	}>({
		theme: "gruvbox-light-soft",
		disabled: false,
		lazy: false,
	}),
	nodes: [ClozeHiddenNode],
	// Upstream's highlighting stays off; it still provides the nodes and indentation.
	dependencies: [configExtension(CodeShikiExtension, { disabled: true })],
	register: (editor, { theme, disabled, lazy }) => {
		if (disabled) return mergeRegister();
		const highlighting = new Set<NodeKey>();
		const loading: Loading = { editor, waiting: new Map() };
		const { $isDue, unregister } = lazy
			? registerLazyHighlighting(editor)
			: { $isDue: () => true, unregister: mergeRegister() };
		const $highlightCode = (code: CodeNode) =>
			$highlight(loading, theme, highlighting, $isDue, code);
		const $textTransform = (node: TextNode) => {
			const code = $findMatchingParent(node, $isCodeNode);
			if (code) $highlightCode(code);
			// Tokens left over from a code block turned into a paragraph.
			else if ($isCodeHighlightNode(node))
				node.replace($createTextNode(node.getTextContent()));
		};
		return mergeRegister(
			unregister,
			editor.registerNodeTransform(CodeNode, $highlightCode),
			editor.registerNodeTransform(TextNode, $textTransform),
			editor.registerNodeTransform(CodeHighlightNode, $textTransform),
			editor.registerNodeTransform(ClozeHiddenNode, $textTransform),
		);
	},
});

/**
 * JSON.stringify replacer dropping the Shiki theme and its colors from code
 * blocks; they depend on the device's color scheme and are re-highlighted on load.
 */
export function stripCodeThemes(this: unknown, key: string, value: unknown) {
	const type = (this as { type?: unknown } | null)?.type;
	if (type !== "code" && type !== "code-highlight") return value;
	if (key === "style") return "";
	return type === "code" && key === "theme" ? undefined : value;
}
