import { ReadingPosition } from "../../../types/elements/readingPosition";

/** Identifies a section across edits elsewhere in its learning asset; only the backend makes one. */
export type SectionKey = string & { readonly __brand: "SectionKey" };

/** A part of a learning asset the reader is asked to recall: from where it starts to where the next one does. */
export interface RecallSectionDto {
	key: SectionKey;
	/** The heading's text, or the opening words of a section that starts without one. */
	heading: string;
	/** Where the section starts: its heading, if it has one. */
	start: ReadingPosition;
	/** The section's last block, after which its checkpoint is shown. */
	end: ReadingPosition;
}
