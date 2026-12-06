import { getRecallFeedback } from "../../../../../api/aiIntegration/api/aiApi";
import {
	RecallFeedbackPointDto,
	RecallSectionRequestDto,
} from "../../../../../api/aiIntegration/dto/recallCoachDto";
import { RecallSectionDto } from "../../../../../api/recall/dto/recallSectionDto";
import useApi from "../../../../../hooks/useApi";
import { landOnBlock } from "../../core/landOnBlock";
import { useReaderCore } from "../../core/readerCoreContext";
import {
	RecallPersist,
	useRecallCheckpointsContext,
} from "./recallCheckpointsContext";
import { quoteBlock, quoteSearchStart, selectQuote } from "./quoteRange";
import { RecallCheckpointState, setFeedback } from "./recallState";

/** One section's checkpoint: its saved state, and the actions that change it, call the AI or show its passages. */
export function useRecallCheckpoint(section: RecallSectionDto) {
	const { learningAssetId, navigate } = useReaderCore();
	const {
		getState,
		updateState,
		saveError,
		aiAvailable,
		feedbackPending,
		setFeedbackPending,
	} = useRecallCheckpointsContext();
	// Only the AI feedback goes through it; its sending state is the provider's, which outlives the card.
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const pending = feedbackPending.has(section.key);

	const state = getState(section.key);
	const update = (
		change: (state: RecallCheckpointState) => RecallCheckpointState,
		persist: RecallPersist = "now",
	) => updateState(section.key, change, persist);

	const sectionRequest: RecallSectionRequestDto = {
		learningAssetId,
		heading: section.heading,
		start: section.start,
		end: section.end,
	};

	async function askFeedback(attemptIndex: number) {
		if (pending) return;
		const attempts = getState(section.key).attempts;
		const attempt = attempts[attemptIndex];
		clearErrorMessage();
		setFeedbackPending(section.key, true);
		const feedback = await callApi(() =>
			getRecallFeedback({
				section: sectionRequest,
				answer: attempt.text,
				earlierTries: attempts
					.slice(0, attemptIndex)
					.filter(earlier => earlier.text.trim())
					.map(earlier => ({
						answer: earlier.text,
						feedback: earlier.feedback,
					})),
			}),
		);
		setFeedbackPending(section.key, false);
		if (feedback)
			update(current => setFeedback(current, attemptIndex, feedback));
	}

	/** Scrolls to a point's passage and selects it, so the reader sees where it is and can extract it. */
	function showInText({ quote, position }: RecallFeedbackPointDto) {
		const from = quoteSearchStart(section.start, position);
		navigate(position.split, (root, scrollElement) =>
			// Found again from the quote, as edits above it move it off its saved block.
			landOnBlock(
				quoteBlock(root, quote, from) ?? position.block,
				block => selectQuote(root, block, quote),
			)(root, scrollElement),
		);
	}

	return {
		state,
		update,
		aiAvailable,
		pending,
		errorMessage,
		saveError: saveError?.key === section.key ? saveError.message : null,
		askFeedback,
		showInText,
	};
}

export type RecallCheckpoint = ReturnType<typeof useRecallCheckpoint>;
