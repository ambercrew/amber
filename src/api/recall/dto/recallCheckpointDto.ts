import { RecallFeedbackDto } from "../../aiIntegration/dto/recallCoachDto";
import { SectionKey } from "./recallSectionDto";

/** Whether a checkpoint is shown in full, collapsed to one line, or not at all. */
export type RecallCheckpointStatus = "shown" | "skipped" | "removed";

/** One try at writing a section down from memory. */
export interface RecallAttemptDto {
	text: string;
	/** The reader is done with it, so it's read-only and can't be fixed after looking at the text. */
	finished: boolean;
	feedback: RecallFeedbackDto | null;
}

/** What the reader did at one section's checkpoint. */
export interface RecallCheckpointDto {
	/** The `key` of the section it's for. */
	sectionKey: SectionKey;
	status: RecallCheckpointStatus;
	/** Oldest first; the last one is the one being written or the latest finished. */
	attempts: RecallAttemptDto[];
}

/** A checkpoint's status and only the attempts that changed since it was last saved. */
export interface SaveRecallCheckpointRequestDto {
	learningAssetId: string;
	sectionKey: SectionKey;
	status: RecallCheckpointStatus;
	/** How many attempts it has now; any saved past it is deleted. */
	attemptCount: number;
	changedAttempts: SaveRecallAttemptRequestDto[];
}

export interface SaveRecallAttemptRequestDto extends RecallAttemptDto {
	/** Its place among the checkpoint's attempts, from 0. */
	number: number;
}
