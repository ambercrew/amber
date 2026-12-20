import { LearningAssetPartSettings } from "../../../types/elements/learningAssetPartSettings";
import { ReadingPosition } from "../../../types/elements/readingPosition";

export interface LearningAssetPartsPreviewRequestDto {
	learningAssetId: string;
	/** `null` uses the defaults for this asset. */
	settings: LearningAssetPartSettings | null;
	/** Starts of the parts joined by hand with the one above. */
	joined: ReadingPosition[];
}

export interface LearningAssetPartsPreviewResponseDto {
	/** The heading levels in the text, highest first. */
	headingLevels: number[];
	hasHorizontalRules: boolean;
	/** The settings used: those asked for, else the asset's defaults. */
	settings: LearningAssetPartSettings;
	parts: LearningAssetPartResponseDto[];
}

export interface LearningAssetPartResponseDto {
	title: string;
	wordCount: number;
	/** Tells the part from the others. */
	start: ReadingPosition;
	/** The parts joined into it, in reading order, aside from the one it's named after. */
	joined: LearningAssetJoinedPartResponseDto[];
}

export interface LearningAssetJoinedPartResponseDto {
	title: string;
	wordCount: number;
	start: ReadingPosition;
	/** Joined by the reader, who can undo it, rather than for being short. */
	byHand: boolean;
	/** What had been joined into it before. */
	joined: LearningAssetJoinedPartResponseDto[];
}
