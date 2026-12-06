import { describe, expect, it } from "vitest";
import {
	cancelAttempt,
	checkpointChanges,
	emptyCheckpointState,
	finishAttempt,
	isRecallWritten,
	setDraft,
	startAttempt,
} from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/recallState";

describe("setDraft", () => {
	it("Should keep a finished try's text when it's edited", () => {
		// Arrange

		const finished = finishAttempt(
			setDraft(emptyCheckpointState(), "First"),
		);

		// Act

		const actual = setDraft(finished, "First, and more");

		// Assert

		expect(actual).toBe(finished);
	});

	it("Should change only the latest try when retrying", () => {
		// Arrange

		const retrying = startAttempt(
			finishAttempt(setDraft(emptyCheckpointState(), "First")),
		);

		// Act

		const actual = setDraft(retrying, "Second");

		// Assert

		expect(actual.attempts.map(attempt => attempt.text)).toEqual([
			"First",
			"Second",
		]);
	});
});

describe("cancelAttempt", () => {
	it("Should drop an unfinished retry when there's an earlier try", () => {
		// Arrange

		const retrying = startAttempt(
			finishAttempt(setDraft(emptyCheckpointState(), "First")),
		);

		// Act

		const actual = cancelAttempt(retrying);

		// Assert

		expect(actual.attempts).toHaveLength(1);
	});

	it("Should keep the only try when there's no earlier one", () => {
		// Arrange

		const state = setDraft(emptyCheckpointState(), "Draft");

		// Act

		const actual = cancelAttempt(state);

		// Assert

		expect(actual).toBe(state);
	});
});

describe("checkpointChanges", () => {
	it("Should send only the edited attempt when an earlier one was saved", () => {
		// Arrange

		const saved = startAttempt(
			finishAttempt(setDraft(emptyCheckpointState(), "First")),
		);

		// Act

		const actual = checkpointChanges(saved, setDraft(saved, "Second"));

		// Assert

		expect(actual).toEqual({
			status: "shown",
			attemptCount: 2,
			changedAttempts: [
				{ number: 1, text: "Second", finished: false, feedback: null },
			],
		});
	});

	it("Should send every attempt when the checkpoint was never saved", () => {
		// Arrange

		const state = setDraft(emptyCheckpointState(), "Draft");

		// Act

		const actual = checkpointChanges(undefined, state);

		// Assert

		expect(actual.changedAttempts).toEqual([
			{ number: 0, text: "Draft", finished: false, feedback: null },
		]);
	});
});

describe("isRecallWritten", () => {
	it("Should be false when the draft is a stray key", () => {
		// Arrange

		const draft = " k ";

		// Act

		const actual = isRecallWritten(draft);

		// Assert

		expect(actual).toBe(false);
	});

	it("Should be true when the draft has a few words", () => {
		// Arrange

		const draft = "Memory fades\nfast.";

		// Act

		const actual = isRecallWritten(draft);

		// Assert

		expect(actual).toBe(true);
	});
});
