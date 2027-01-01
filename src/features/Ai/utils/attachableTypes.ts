import { SVG_MIME } from "../../../utils/svgToPng";

/** The pictures `attachAiPictureAction` takes. */
const AI_PICTURE_TYPES = [
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/gif",
	SVG_MIME,
];

/** The documents `upload_document` can read. */
const DOCUMENT_EXTENSIONS = [".pdf", ".txt", ".md"];

/** What the chat's attach button offers. */
export const ATTACHABLE_FILES_ACCEPT = [
	...AI_PICTURE_TYPES,
	...DOCUMENT_EXTENSIONS,
].join(",");

/** Whether `upload_document` can read `file`, told by its name, as some systems give Markdown no type. */
export function isAttachableDocument({ name }: File): boolean {
	return DOCUMENT_EXTENSIONS.some(extension =>
		name.toLowerCase().endsWith(extension),
	);
}
