/** Tag the backend wraps an editable argument in, in an approval card; keep in sync with `approval_field.rs`. */
const APPROVAL_FIELD =
	/<approval-field data-name="(\w+)">([\s\S]*?)<\/approval-field>/;

/** A piece of an approval card's markdown; `name` is the call's argument it shows, if the user can edit it. */
export interface ApprovalPart {
	name?: string;
	markdown: string;
}

/** Splits an approval card's markdown at the arguments it shows, in order, without their tags. */
export function parseApprovalParts(markdown: string): ApprovalPart[] {
	// Splitting on two groups gives the text before a field, its name and its text, and again.
	const pieces = markdown.split(APPROVAL_FIELD);
	const parts: ApprovalPart[] = [];
	for (let i = 0; i < pieces.length; i += 3) {
		if (pieces[i]) parts.push({ markdown: pieces[i] });
		if (i + 2 < pieces.length)
			parts.push({ name: pieces[i + 1], markdown: pieces[i + 2] });
	}
	return parts;
}
