import { createContext, use } from "react";
import {
	RecallFeedbackPointDto,
	RecallPointKind,
} from "../../../../../api/aiIntegration/dto/recallCoachDto";
import {
	RecallSectionDto,
	SectionKey,
} from "../../../../../api/recall/dto/recallSectionDto";
import { RecallCheckpointState } from "./recallState";

/** A missed or wrong point of an open feedback, marked in the gutter beside the block its quote starts in. */
export type RecallGutterPoint = RecallFeedbackPointDto & {
	kind: Exclude<RecallPointKind, "covered">;
	/** Its section's first block in the point's split, where its quote is searched from. */
	from: number;
};

/** When a change is saved: at once, or after the reader pauses typing. */
export type RecallPersist = "now" | "soon";

export interface RecallCheckpointsContextValue {
	/** The sections that get a checkpoint, in document order; empty when the profile turns them off. */
	sections: RecallSectionDto[];
	/** Whether AI feedback is offered: AI is on in Settings. */
	aiAvailable: boolean;
	getState: (key: SectionKey) => RecallCheckpointState;
	updateState: (
		key: SectionKey,
		update: (state: RecallCheckpointState) => RecallCheckpointState,
		persist: RecallPersist,
	) => void;
	/** The last save's error, shown on the checkpoint it came from. */
	saveError: { key: SectionKey; message: string } | null;
	/** Sections whose AI feedback is being asked for, kept while their card is unmounted. */
	feedbackPending: ReadonlySet<SectionKey>;
	setFeedbackPending: (key: SectionKey, pending: boolean) => void;
	/** The missed and wrong points of each shown checkpoint's viewed try, marked in the gutter; none while the text is blurred. */
	gutterPoints: RecallGutterPoint[];
	/** The try a section's card shows, `null` for the latest; kept while the card is unmounted. */
	viewedAttemptOf: (key: SectionKey) => number | null;
	setViewedAttempt: (key: SectionKey, attempt: number | null) => void;
}

export const RecallCheckpointsContext =
	createContext<RecallCheckpointsContextValue | null>(null);

export function useRecallCheckpointsContext(): RecallCheckpointsContextValue {
	const value = use(RecallCheckpointsContext);
	if (!value)
		throw new Error(
			"useRecallCheckpointsContext must be used inside RecallCheckpointsProvider",
		);
	return value;
}
