import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import {
	escapeClozeAnswer,
	escapeClozeText,
} from "../../../../components/Editor/plugins/ClozePlugin/clozeSyntax";
import { CreateCardDto } from "../../../../types/elements/createCardDto";
import { CreateExtractDto } from "../../../../types/elements/createExtractDto";
import { CreateMetaDto } from "../../../../types/elements/createMetaDto";
import { ElementId } from "../../../../types/elements/elementId";
import { escapeHtml } from "../../../../utils/escapeHtml";
import { sanitizeHtml } from "../../../../utils/sanitizeHtml";

// Each page becomes its own unstyled paragraph: the selection plugin reads plain text only.
export function selectedTextToHtml(pages: string[]): string {
	return pages
		.map(page => page.trim())
		.filter(Boolean)
		.map(page => `<p>${escapeHtml(page)}</p>`)
		.join("");
}

/** One page of a cloze selection: the page's text split around the selected part. */
export interface ClozePageText {
	before: string;
	hidden: string;
	after: string;
}

/** The cloze's text: each page's in its own paragraph, with its selected part to be hidden. What reads as
 * syntax in the text is escaped, as only the selection is a cloze. */
export function clozeTextToHtml(pages: ClozePageText[]): string {
	return pages
		.map(({ before, hidden, after }) => {
			const [start, end] = [before, after].map(text =>
				escapeClozeText(text),
			);
			return hidden.trim()
				? `<p>${escapeHtml(`${start}{{${escapeClozeAnswer(hidden)}}}${end}`)}</p>`
				: `<p>${escapeHtml(start + escapeClozeText(hidden) + end)}</p>`;
		})
		.join("");
}

/** Builds the DTO for an extract created from a PDF text selection, or
 * `null` when the selection was empty/whitespace-only. */
export function buildExtractDto(
	pages: string[],
	parent: ElementId,
): CreateExtractDto | null {
	const text = pages.join(" ").trim();
	if (!text) return null;

	return {
		id: crypto.randomUUID(),
		meta: {
			name: null,
			parent,
			origin: { type: "inherited" },
		},
		content: htmlToLexicalJson(sanitizeHtml(selectedTextToHtml(pages))),
	};
}

/** Builds the DTO for a cloze card created from a PDF text selection, or
 * `null` when the selection was empty/whitespace-only. */
export function buildClozeCardDto(
	pages: ClozePageText[],
	meta: CreateMetaDto,
): CreateCardDto | null {
	if (!pages.some(({ hidden }) => hidden.trim())) return null;

	return {
		id: crypto.randomUUID(),
		meta,
		content: {
			type: "cloze",
			text: htmlToLexicalJson(sanitizeHtml(clozeTextToHtml(pages))),
			extra: null,
		},
	};
}
