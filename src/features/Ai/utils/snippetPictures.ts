import { assetSrc } from "../../../utils/assetUrl";

/** Read by `snippet_pictures.rs` too, and stored with the chat, so it's for good. */
const PICTURE_REFERENCE = /!\[\]\(amber-asset:([0-9a-f]{64})\)/;

/** Marks where an attached picture was in a context snippet's text. */
export function snippetPictureReference(assetId: string): string {
	return `![](${assetSrc(assetId)})`;
}

/** A snippet's text and the pictures in it, in order. */
export function splitSnippet(
	snippet: string,
): (string | { pictureId: string })[] {
	// Splitting by a pattern with a group puts what it matched at the odd places.
	return snippet
		.split(PICTURE_REFERENCE)
		.map((part, index) => (index % 2 === 1 ? { pictureId: part } : part))
		.filter(part => typeof part !== "string" || part.trim() !== "");
}

/** A snippet where only text can be shown. */
export function snippetAsText(snippet: string): string {
	return splitSnippet(snippet)
		.map(part => (typeof part === "string" ? part : "[Picture]"))
		.join("");
}
