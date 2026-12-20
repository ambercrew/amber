import { LearningAssetPartSettings } from "../../../types/elements/learningAssetPartSettings";
import { ReadingPosition } from "../../../types/elements/readingPosition";

/** Splits as previewed: the same `settings` and `joined` give the same parts, of which `parts` are made. */
export interface SplitLearningAssetRequestDto {
	learningAssetId: string;
	settings: LearningAssetPartSettings;
	/** Starts of the parts joined by hand with the one above. */
	joined: ReadingPosition[];
	/** The parts to make, in reading order. */
	parts: ChosenPartDto[];
}

export interface ChosenPartDto {
	/** The id of the learning asset the part becomes. */
	id: string;
	/** The previewed part's start. */
	start: ReadingPosition;
}
