import { markdownToHtml } from "../../../utils/markdownToHtml";
import { deriveTitle } from "../utils/deriveTitle";
import { addHeadingIds } from "./headingIds";

export interface MarkdownExtraction {
	title: string | null;
	authors: string | null;
	publicationDate: string | null;
	html: string;
}

export function extractMarkdown(text: string): MarkdownExtraction {
	const html = addHeadingIds(markdownToHtml(text));
	if (html.trim().length === 0) {
		throw new Error("no-content");
	}

	return {
		title: deriveTitle(html, text),
		authors: null,
		publicationDate: null,
		html,
	};
}
