import {
	ANCHOR_ATTRIBUTE,
	ANCHOR_TAG_NAME,
} from "../../../components/Editor/plugins/AnchorPlugin/anchorConstants";

const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";

// A target starting with one of these stands for its first block, as the editor anchors blocks.
const BLOCK_TAGS = new Set([
	"ARTICLE",
	"ASIDE",
	"BLOCKQUOTE",
	"DD",
	"DIV",
	"DL",
	"DT",
	"FIGCAPTION",
	"FIGURE",
	"FOOTER",
	"H1",
	"H2",
	"H3",
	"H4",
	"H5",
	"H6",
	"HEADER",
	"HR",
	"LI",
	"MAIN",
	"NAV",
	"OL",
	"P",
	"PRE",
	"SECTION",
	"TABLE",
	"TBODY",
	"TD",
	"TFOOT",
	"TH",
	"THEAD",
	"TR",
	"UL",
]);

// Bounds the walk from an empty target to the content standing for it.
const MAX_HOST_STEPS = 50;

// Content a target can hold without any text.
const MEDIA_SELECTOR = "img, svg, picture, video, audio, iframe, math";

/**
 * Before sanitizing drops ids: wraps the target of each in-document link in an `ANCHOR_TAG_NAME` the
 * editor anchors its block by, and points the link at it as `#anchor`. Other links are left as they are.
 */
export function markLinkTargets(doc: Document, baseUrl: string | null): void {
	const page = baseUrl === null ? null : withoutFragment(baseUrl);
	const anchorOfHost = new Map<Element, string>();

	for (const link of doc.body.querySelectorAll("a[href]")) {
		const id = fragmentOf(link.getAttribute("href") ?? "", page);
		if (id === null) continue;
		const target = findTarget(doc, id);
		const host = target && anchorHost(target, doc.body);
		if (!host) continue;

		let anchor = anchorOfHost.get(host);
		if (anchor === undefined) {
			anchor = id;
			anchorOfHost.set(host, anchor);
			wrapLeadingContent(host, anchor);
		}
		link.setAttribute("href", `#${anchor}`);
	}
}

/** The anchors `markLinkTargets` left in `body`, once sanitized, so links to the others can be resolved as before. */
export function anchorsIn(body: HTMLElement): Set<string> {
	const anchors = new Set<string>();
	for (const wrapper of body.querySelectorAll(ANCHOR_TAG_NAME)) {
		const anchor = wrapper.getAttribute(ANCHOR_ATTRIBUTE);
		if (anchor) anchors.add(anchor);
	}
	return anchors;
}

/**
 * Every heading in document order, keyed by its text, with the id a link names it by (else `null`):
 * Defuddle drops headings' ids, so `restoreHeadingIds` gives them back to the headings of its output.
 */
export function rememberHeadingTargets(
	doc: Document,
	baseUrl: string,
): HeadingTarget[] {
	const page = withoutFragment(baseUrl);
	const idOfHeading = new Map<Element, string>();
	for (const link of doc.body.querySelectorAll("a[href]")) {
		const id = fragmentOf(link.getAttribute("href") ?? "", page);
		if (id === null) continue;
		const target = findTarget(doc, id);
		const heading = target && headingOf(target);
		if (heading && !idOfHeading.has(heading)) idOfHeading.set(heading, id);
	}

	const targets: HeadingTarget[] = [];
	for (const heading of doc.body.querySelectorAll(HEADING_SELECTOR)) {
		const key = textKey(heading.textContent);
		if (key) targets.push({ id: idOfHeading.get(heading) ?? null, key });
	}
	return targets;
}

export interface HeadingTarget {
	id: string | null;
	key: string;
}

/**
 * Gives the headings of Defuddle's output `html` the ids `rememberHeadingTargets` found, matching them
 * by text in order, so the n-th heading of a text gets the n-th one's id.
 */
export function restoreHeadingIds(
	html: string,
	targets: HeadingTarget[],
): string {
	if (targets.every(({ id }) => id === null)) return html;
	const idsByKey = new Map<string, (string | null)[]>();
	for (const { id, key } of targets) {
		const ids = idsByKey.get(key);
		if (ids) ids.push(id);
		else idsByKey.set(key, [id]);
	}

	const doc = new DOMParser().parseFromString(html, "text/html");
	for (const heading of doc.body.querySelectorAll(HEADING_SELECTOR)) {
		if (heading.id) continue;
		const id = idsByKey.get(textKey(heading.textContent))?.shift();
		if (id && !doc.getElementById(id)) heading.id = id;
	}
	return doc.body.innerHTML;
}

/** The target `href` names in this page, or `null` for a link elsewhere (or to the page's top). */
function fragmentOf(href: string, page: string | null): string | null {
	if (href.startsWith("#")) return decodeFragment(href.slice(1));
	if (page === null || !URL.canParse(href, page)) return null;
	const url = new URL(href, page);
	if (!url.hash || withoutFragment(url.href) !== page) return null;
	return decodeFragment(url.hash.slice(1));
}

function decodeFragment(fragment: string): string | null {
	if (!fragment) return null;
	try {
		return decodeURIComponent(fragment);
	} catch {
		return fragment;
	}
}

function withoutFragment(url: string): string {
	return URL.canParse(url) ? new URL(url).href.replace(/#.*$/, "") : url;
}

/** The element `id` names: by id, or an old-style `<a name>`. */
function findTarget(doc: Document, id: string): Element | null {
	const target =
		doc.getElementById(id) ??
		Array.from(doc.getElementsByName(id)).find(
			element => element.tagName === "A",
		) ??
		null;
	return target && doc.body.contains(target) ? target : null;
}

/** Where the target's content starts: past an empty `<a name>` and into a section, list or table it begins. */
function anchorHost(target: Element, body: HTMLElement): Element | null {
	let host: Element | null = target;
	for (let step = 0; host && host !== body && step < MAX_HOST_STEPS; step++) {
		if (!hasContent(host)) {
			host = contentAfter(host, body);
			continue;
		}
		const first = firstContentChild(host);
		if (first instanceof Element && BLOCK_TAGS.has(first.tagName)) {
			host = first;
			continue;
		}
		return host;
	}
	return null;
}

/** What an empty target stands for: the rest of its parent, else whatever follows the parent. */
function contentAfter(target: Element, body: HTMLElement): Element | null {
	for (
		let node: Element | null = target;
		node && node !== body;
		node = node.parentElement
	) {
		for (let next = node.nextSibling; next; next = next.nextSibling) {
			if (next instanceof Element && hasContent(next)) return next;
			if (next.nodeType === Node.TEXT_NODE && next.textContent?.trim())
				return node.parentElement;
		}
	}
	return null;
}

function hasContent(element: Element): boolean {
	return (
		!!element.textContent?.trim() ||
		element.matches(MEDIA_SELECTOR) ||
		element.querySelector(MEDIA_SELECTOR) !== null
	);
}

/** Wraps the host's content up to its first block, so the wrapper never holds a block the parser would move. */
function wrapLeadingContent(host: Element, anchor: string): void {
	const wrapper = host.ownerDocument.createElement(ANCHOR_TAG_NAME);
	wrapper.setAttribute(ANCHOR_ATTRIBUTE, anchor);
	while (host.firstChild && !isBlock(host.firstChild))
		wrapper.append(host.firstChild);
	host.prepend(wrapper);
}

function headingOf(target: Element): Element | null {
	const heading = target.closest(HEADING_SELECTOR);
	if (heading) return heading;
	const first = firstContentChild(target);
	return first instanceof Element && first.matches(HEADING_SELECTOR)
		? first
		: null;
}

function firstContentChild(element: Element): ChildNode | null {
	for (const child of element.childNodes) {
		if (child.nodeType === Node.ELEMENT_NODE) return child;
		if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
			return child;
	}
	return null;
}

function isBlock(node: ChildNode): boolean {
	return node instanceof Element && BLOCK_TAGS.has(node.tagName);
}

/** A heading's text without spacing, punctuation or a permalink's `#`/`¶`, which Defuddle may drop. */
function textKey(text: string | null): string {
	return (text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
