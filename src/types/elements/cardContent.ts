/** A question and an answer, each Lexical JSON, empty when nothing's written. */
export interface BasicContent {
	type: "basic";
	front: string;
	back: string;
}

/** One text, part of it hidden until the answer is shown in its place. */
interface InPlaceFields {
	text: string;
	/** Shown with the answer, such as Anki's Back Extra; null when there's nothing to show. */
	extra: string | null;
}

/** Hides what its text's `{{answer::hint}}` syntax says (`ClozeSyntaxPlugin`). */
export interface ClozeContent extends InPlaceFields {
	type: "cloze";
}

/** Hides part of its text's image, under the mask the image's `occlusionTarget` names. */
export interface OcclusionContent extends InPlaceFields {
	type: "imageOcclusion";
}

/** What a card holds, by its type. */
export type CardContent = BasicContent | ClozeContent | OcclusionContent;

/** The content's documents, in the order search and find in page go through them. */
export function cardDocuments(content: CardContent): [string, string] {
	return content.type === "basic"
		? [content.front, content.back]
		: [content.text, content.extra ?? ""];
}
