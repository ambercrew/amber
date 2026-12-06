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
	/** The reader's earlier tries, oldest first. */
	earlierTries: EarlierRecallTryDto[];
}

/** An earlier try, with the feedback it got, so feedback on the next stays consistent with it. */
export interface EarlierRecallTryDto {
	answer: string;
	feedback: RecallFeedbackDto | null;
}

export interface RecallFeedbackDto {
	summary: string;
	points: RecallFeedbackPointDto[];
}
