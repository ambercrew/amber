/** Where a collected piece sits in the source, to draw it there and highlight it once its extract exists. */
export type CollectedPieceSource =
	| {
			kind: "text";
			/** Which editor of the element it was taken from: a learning asset's split, 0 in an extract, 0 or 1 for a card's front or back. */
			seq: number;
			/** Where it was in the split's text when collected, an equation or image counting as one character. */
			start: number;
			end: number;
			/** The text between them, to tell whether the source changed since. */
			text: string;
			/** The text just before and after it, to find it again once edits elsewhere moved it. */
			before: string;
			after: string;
	  }
	| {
			kind: "pdf";
			regions: { pageIndex: number; rect: CollectedPieceRect }[];
	  };

/** A rectangle on a PDF page, in page units (`PageRect`). */
export interface CollectedPieceRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** A selection or captured area waiting to become part of one extract. */
export interface CollectedPiece {
	id: string;
	/** A line of its text, for the list; empty for an image. */
	preview: string;
	/** A captured area's picture, for the list's thumbnail. */
	imageSrc?: string;
	/** The piece as Lexical JSON, whose root's children go into the extract. */
	content: string;
	source: CollectedPieceSource;
}
