import {
	RecallAttemptDto,
	RecallCheckpointDto,
	RecallCheckpointStatus,
	SaveRecallCheckpointRequestDto,
} from "../../../../../api/recall/dto/recallCheckpointDto";
import { RecallFeedbackDto } from "../../../../../api/aiIntegration/dto/recallCoachDto";

/** Fewer words than this is no recall to finish or check, such as a stray key. */
export const MIN_RECALL_WORDS = 3;

export function isRecallWritten(text: string): boolean {
	return text.trim().split(/\s+/).length >= MIN_RECALL_WORDS;
}

/** A checkpoint as the reader left it, without the section it's for. */
export type RecallCheckpointState = Omit<RecallCheckpointDto, "sectionKey">;

export function emptyCheckpointState(): RecallCheckpointState {
	return {
		status: "shown",
		attempts: [{ text: "", finished: false, feedback: null }],
	};
}

/** What a save sends: the status, and the attempts that aren't the ones last saved (`saved`). */
export function checkpointChanges(
	saved: RecallCheckpointState | undefined,
	current: RecallCheckpointState,
): Omit<SaveRecallCheckpointRequestDto, "learningAssetId" | "sectionKey"> {
	return {
		status: current.status,
		attemptCount: current.attempts.length,
		changedAttempts: current.attempts.flatMap((attempt, number) =>
			attempt === saved?.attempts[number] ? [] : [{ ...attempt, number }],
		),
	};
}

export function currentAttempt(state: RecallCheckpointState): RecallAttemptDto {
	return state.attempts[state.attempts.length - 1];
}

function withCurrent(
	state: RecallCheckpointState,
	change: Partial<RecallAttemptDto>,
): RecallCheckpointState {
	const last = state.attempts.length - 1;
	return {
		...state,
		attempts: state.attempts.map((attempt, index) =>
			index === last ? { ...attempt, ...change } : attempt,
		),
	};
}

/** Sets the latest try's text, unless it's finished: a finished try can't be fixed after looking. */
export function setDraft(
	state: RecallCheckpointState,
	text: string,
): RecallCheckpointState {
	return currentAttempt(state).finished
		? state
		: withCurrent(state, { text });
}

export function finishAttempt(
	state: RecallCheckpointState,
): RecallCheckpointState {
	return withCurrent(state, { finished: true });
}

export function setFeedback(
	state: RecallCheckpointState,
	attemptIndex: number,
	feedback: RecallFeedbackDto,
): RecallCheckpointState {
	return {
		...state,
		attempts: state.attempts.map((attempt, index) =>
			index === attemptIndex ? { ...attempt, feedback } : attempt,
		),
	};
}

export function startAttempt(
	state: RecallCheckpointState,
): RecallCheckpointState {
	return {
		...state,
		attempts: [
			...state.attempts,
			{ text: "", finished: false, feedback: null },
		],
	};
}

/** Drops an unfinished retry, giving the reader back the tries they had. */
export function cancelAttempt(
	state: RecallCheckpointState,
): RecallCheckpointState {
	if (state.attempts.length < 2 || currentAttempt(state).finished)
		return state;
	return { ...state, attempts: state.attempts.slice(0, -1) };
}

export function setStatus(
	state: RecallCheckpointState,
	status: RecallCheckpointStatus,
): RecallCheckpointState {
	return { ...state, status };
}
