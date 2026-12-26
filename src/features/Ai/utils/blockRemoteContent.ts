import { assetIdFromSrc } from "../../../utils/assetUrl";

/**
 * Keeps AI-authored HTML from loading anything by itself, as text the AI read could make it put the user's
 * content in a URL. Remote images become links, and styles that could load one are dropped.
 */
export function blockRemoteContent(root: HTMLElement) {
	for (const image of root.querySelectorAll("img")) {
		const src = image.getAttribute("src") ?? "";
		if (/^data:image\//i.test(src) || assetIdFromSrc(src) !== null)
			continue;
		image.replaceWith(imageLink(image, src));
	}
	for (const element of root.querySelectorAll("[style]")) {
		if (canLoad(element.getAttribute("style") ?? ""))
			element.removeAttribute("style");
	}
}

function imageLink(image: HTMLImageElement, src: string): Node {
	const text = image.alt === "" ? src : image.alt;
	// Links can't nest, so an image in one leaves its text there, as does one with no address to open.
	if (!/^(https?:)?\/\//i.test(src) || image.closest("a"))
		return image.ownerDocument.createTextNode(text);
	const link = image.ownerDocument.createElement("a");
	link.href = src;
	link.title = src;
	link.textContent = text;
	return link;
}

/** Whether a style calls any function but `calc`, which KaTeX uses, or has an escape that could hide one. */
function canLoad(style: string): boolean {
	return /[\\(]/.test(style.replace(/calc\(/gi, ""));
}
