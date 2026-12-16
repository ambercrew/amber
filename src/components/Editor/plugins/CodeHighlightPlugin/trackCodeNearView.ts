import { getOverflowAncestors } from "@floating-ui/dom";
import { CodeNode } from "@lexical/code-core";
import { type LexicalEditor, mergeRegister, type NodeKey } from "lexical";

/** A view's height past each edge, so code is usually colored before it's scrolled into view. */
const NEAR_VIEW_MARGIN = "100% 0px";

/** What `root` scrolls in: the margin only counts past an observer's own root, not a scroller inside it. */
function scrollerOf(root: HTMLElement): Element | null {
	const scroller = getOverflowAncestors(root).find(
		ancestor =>
			ancestor instanceof Element &&
			/auto|scroll/.test(getComputedStyle(ancestor).overflowY),
	);
	return (scroller as Element | undefined) ?? null;
}

/** Reports each of the editor's code blocks once it's in or near the view, again if its element is replaced. */
export function trackCodeNearView(
	editor: LexicalEditor,
	onNearView: (keys: NodeKey[]) => void,
): () => void {
	const elements = new Map<NodeKey, Element>();
	const keys = new WeakMap<Element, NodeKey>();
	let observer: IntersectionObserver | null = null;

	const handleIntersections = (entries: IntersectionObserverEntry[]) => {
		const near: NodeKey[] = [];
		for (const { isIntersecting, target } of entries) {
			const key = keys.get(target);
			if (!isIntersecting || key === undefined) continue;
			observer?.unobserve(target);
			near.push(key);
		}
		if (near.length > 0) onNearView(near);
	};

	return mergeRegister(
		editor.registerRootListener(root => {
			observer?.disconnect();
			observer =
				root &&
				new IntersectionObserver(handleIntersections, {
					root: scrollerOf(root),
					rootMargin: NEAR_VIEW_MARGIN,
				});
			for (const element of elements.values()) observer?.observe(element);
		}),
		editor.registerMutationListener(CodeNode, mutations => {
			for (const [key, mutation] of mutations) {
				const previous = elements.get(key);
				const element =
					mutation === "destroyed"
						? null
						: editor.getElementByKey(key);
				if (element === (previous ?? null)) continue;
				if (previous) observer?.unobserve(previous);
				if (!element) {
					elements.delete(key);
					continue;
				}
				elements.set(key, element);
				keys.set(element, key);
				observer?.observe(element);
			}
		}),
		() => observer?.disconnect(),
	);
}
