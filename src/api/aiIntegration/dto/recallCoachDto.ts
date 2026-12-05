import { ReadingPosition } from "../../../types/elements/readingPosition";

/** A section of a learning asset, from its heading (`start`) to its last block (`end`). */
export interface RecallSectionRequestDto {
	learningAssetId: string;
	heading: string;
	start: ReadingPosition;
	end: ReadingPosition;
}

export type RecallPointKind = "covered" | "missed" | "incorrect";

export interface RecallFeedbackPointDto {
	kind: RecallPointKind;
	point: string;
	quote: string;
	/** The block the quote starts in. */
	position: ReadingPosition;
}

export interface RecallFeedbackRequestDto {
	section: RecallSectionRequestDto;
	answer: string;
	/** What the reader wrote in their earlier tries, oldest first. */
	earlierAnswers: string[];
}

export interface RecallFeedbackDto {
	summary: string;
	points: RecallFeedbackPointDto[];
}
