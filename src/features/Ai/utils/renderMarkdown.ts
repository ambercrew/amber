import { marked } from "marked";
import markedKatex from "marked-katex-extension";
import "katex/dist/katex.min.css";
import { sanitizeBody } from "../../../utils/sanitizeHtml";
import { ELEMENT_REFERENCE_TAG } from "../../../api/aiIntegration/dto/elementReference";
import { blockRemoteContent } from "./blockRemoteContent";

marked.use(markedKatex({ throwOnError: false, output: "html" }));

/** Renders AI-authored Markdown (with KaTeX math) to sanitized HTML, keeping `<element-ref>` tags. */
export function renderMarkdown(value: string) {
	const html = marked.parse(value, { async: false }) as string;
	// Parsed apart from the page, so nothing loads before it's blocked.
	const { body } = new DOMParser().parseFromString(html, "text/html");
	const sanitized = sanitizeBody(body, [ELEMENT_REFERENCE_TAG]);
	blockRemoteContent(sanitized);
	return sanitized.innerHTML;
}
