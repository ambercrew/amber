/** Tag the backend wraps a labelled text in, in an approval card; keep in sync with `approval_field.rs`. */
const APPROVAL_FIELD =
	/<approval-field data-label="([^"]*)"(?: data-name="(\w+)")?>([\s\S]*?)<\/approval-field>/;
const GROUPS = 3;

/** A piece of an approval card's markdown. */
export interface ApprovalPart {
	/** What the text is called, e.g. "Front"; none for the text around the fields. */
	label?: string;
	/** The call's argument it shows, if the user can edit it. */
	name?: string;
	markdown: string;
}

/** Splits an approval card's markdown at the texts it labels, in order, without their tags. */
export function parseApprovalParts(markdown: string): ApprovalPart[] {
	// Splitting on groups gives the text before a field, its label, name and text, and again.
	const pieces: (string | undefined)[] = markdown.split(APPROVAL_FIELD);
	const parts: ApprovalPart[] = [];
	for (let i = 0; i < pieces.length; i += GROUPS + 1) {
		const around = pieces[i]?.trim();
		if (around) parts.push({ markdown: around });
		if (i + GROUPS < pieces.length) {
			const [label, name, text = ""] = pieces.slice(i + 1);
			parts.push({ label, name, markdown: text });
		}
	}
	return parts;
}
