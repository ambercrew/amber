import { useState } from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getRecallFeedback } from "../../../../../../api/aiIntegration/api/aiApi";
import {
	RecallSectionDto,
	SectionKey,
} from "../../../../../../api/recall/dto/recallSectionDto";
import {
	ReaderCore,
	ReaderCoreContext,
	SplitContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import { landOnBlock } from "../../../../../../features/ElementViewer/LearningAssetView/core/landOnBlock";
import RecallCheckpointCard from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/RecallCheckpointCard";
import {
	RecallCheckpointsContext,
	RecallCheckpointsContextValue,
} from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/recallCheckpointsContext";
import {
	emptyCheckpointState,
	finishAttempt,
	RecallCheckpointState,
	setDraft,
	setFeedback,
	setStatus,
	startAttempt,
} from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/recallState";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../../api/aiIntegration/api/aiApi"));
vi.mock(
	import("../../../../../../features/ElementViewer/LearningAssetView/core/landOnBlock"),
);

const SECTION: RecallSectionDto = {
	key: "the forgetting curve#0" as SectionKey,
	heading: "The forgetting curve",
	start: { split: 1, block: 0 },
	end: { split: 1, block: 3 },
};

const FEEDBACK = {
	summary: "You've got the shape of the curve right.",
	points: [
		{
			kind: "missed" as const,
			point: "He measured memory by savings.",
			quote: "he measured savings",
			position: { split: 1, block: 2 },
		},
	],
};

type Updater = (
	update: (state: RecallCheckpointState) => RecallCheckpointState,
) => void;

interface CardOptions {
	aiAvailable?: boolean;
	/** The try the provider remembers picked, as an unmounted card left it. */
	viewedAttempt?: number;
	/** Whether the provider is asking for the section's feedback, as an unmounted card left it. */
	feedbackPending?: boolean;
}

function Harness({
	initial,
	blurText,
	setViewedAttempt,
	navigate,
	onUpdateReady,
	options,
}: {
	initial: RecallCheckpointState;
	onUpdateReady?: (update: Updater) => void;
	navigate: ReaderCore["navigate"];
	blurText: ReaderCore["blurText"];
	setViewedAttempt: RecallCheckpointsContextValue["setViewedAttempt"];
	options: CardOptions;
}) {
	const [viewedAttempt, setViewedAttemptState] = useState<number | null>(
		options.viewedAttempt ?? null,
	);
	const [states, setStates] = useState(
		() => new Map([[SECTION.key, initial]]),
	);
	const [feedbackPending, setFeedbackPending] = useState<
		ReadonlySet<SectionKey>
	>(() => new Set(options.feedbackPending ? [SECTION.key] : []));
	onUpdateReady?.(update =>
		setStates(previous =>
			new Map(previous).set(
				SECTION.key,
				update(previous.get(SECTION.key)!),
			),
		),
	);
	const value = {
		sections: [SECTION],
		aiAvailable: options.aiAvailable ?? true,
		getState: (key: SectionKey) =>
			states.get(key) ?? emptyCheckpointState(),
		updateState: (
			key: SectionKey,
			update: (state: RecallCheckpointState) => RecallCheckpointState,
		) =>
			setStates(previous =>
				new Map(previous).set(
					key,
					update(previous.get(key) ?? emptyCheckpointState()),
				),
			),
		saveError: null,
		feedbackPending,
		setFeedbackPending: (key: SectionKey, pending: boolean) =>
			setFeedbackPending(new Set(pending ? [key] : [])),
		gutterPoints: [],
		viewedAttemptOf: () => viewedAttempt,
		setViewedAttempt: (key: SectionKey, attempt: number | null) => {
			setViewedAttempt(key, attempt);
			setViewedAttemptState(attempt);
		},
	};
	const core = {
		learningAssetId: "asset-1",
		navigate,
		blurText,
	} as unknown as ReaderCore;
	return (
		<ReaderCoreContext value={core}>
			<SplitContext value={SECTION.end.split}>
				<RecallCheckpointsContext value={value}>
					<RecallCheckpointCard section={SECTION} />
				</RecallCheckpointsContext>
			</SplitContext>
		</ReaderCoreContext>
	);
}

function renderCard(
	initial: RecallCheckpointState = emptyCheckpointState(),
	options: CardOptions = {},
) {
	const blurText = vi.fn();
	const setViewedAttempt = vi.fn();
	const navigate = vi.fn<ReaderCore["navigate"]>();
	let updateFromOutside: Updater = () => {};
	renderWithProviders(
		<Harness
			initial={initial}
			blurText={blurText}
			setViewedAttempt={setViewedAttempt}
			navigate={navigate}
			onUpdateReady={update => (updateFromOutside = update)}
			options={options}
		/>,
	);
	return {
		blurText,
		setViewedAttempt,
		navigate,
		updateFromOutside: (...args: Parameters<Updater>) =>
			updateFromOutside(...args),
	};
}

describe("RecallCheckpointCard", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("Should hide the text when the reader starts writing", () => {
		// Arrange

		const { blurText } = renderCard();

		// Act

		fireEvent.focus(
			screen.getByLabelText("What you remember of The forgetting curve"),
		);

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, true);
	});

	it("Should show the text again when a sync removes the checkpoint while the reader writes", () => {
		// Arrange

		const { blurText, updateFromOutside } = renderCard();
		fireEvent.focus(
			screen.getByLabelText("What you remember of The forgetting curve"),
		);

		// Act

		act(() => updateFromOutside(state => setStatus(state, "removed")));

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, false);
	});

	it("Should scroll the recall step into view when the reader starts writing", async () => {
		// Arrange

		const { navigate } = renderCard();

		// Act

		fireEvent.focus(
			screen.getByLabelText("What you remember of The forgetting curve"),
		);
		await act(() => new Promise(resolve => requestAnimationFrame(resolve)));

		// Assert

		expect(navigate).toHaveBeenCalledWith(
			SECTION.end.split,
			expect.any(Function),
		);
	});

	it("Should not scroll when the card first renders", async () => {
		// Arrange

		const { navigate } = renderCard();

		// Act

		await act(() => new Promise(resolve => requestAnimationFrame(resolve)));

		// Assert

		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should show the text again and keep the draft when the reader clicks outside the card", () => {
		// Arrange

		const { blurText } = renderCard();
		const box = screen.getByLabelText(
			"What you remember of The forgetting curve",
		);
		fireEvent.focus(box);
		fireEvent.change(box, { target: { value: "Memory fades" } });

		// Act

		fireEvent.mouseDown(document.body);

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, false);
		expect(box).toHaveValue("Memory fades");
	});

	it("Should show the text again when the reader presses Escape while writing", () => {
		// Arrange

		const { blurText } = renderCard();
		const box = screen.getByLabelText(
			"What you remember of The forgetting curve",
		);
		fireEvent.focus(box);

		// Act

		fireEvent.keyDown(box, { key: "Escape" });

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, false);
	});

	it("Should ask for AI feedback when the reader presses mod+Enter while writing", async () => {
		// Arrange

		vi.mocked(getRecallFeedback).mockResolvedValue(FEEDBACK);
		renderCard(setDraft(emptyCheckpointState(), "Memory fades fast."));
		const box = screen.getByLabelText(
			"What you remember of The forgetting curve",
		);
		fireEvent.focus(box);

		// Act

		await act(async () =>
			fireEvent.keyDown(box, { key: "Enter", ctrlKey: true }),
		);

		// Assert

		expect(getRecallFeedback).toHaveBeenCalledWith(
			expect.objectContaining({ answer: "Memory fades fast." }),
		);
	});

	it("Should finish the try when the reader presses mod+Enter with AI off", () => {
		// Arrange

		const { blurText } = renderCard(
			setDraft(emptyCheckpointState(), "Memory fades fast."),
			{ aiAvailable: false },
		);
		const box = screen.getByLabelText(
			"What you remember of The forgetting curve",
		);
		fireEvent.focus(box);

		// Act

		fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, false);
		expect(
			screen.getByRole("button", { name: "Try again" }),
		).toBeInTheDocument();
	});

	it("Should do nothing when the reader presses mod+Enter with an empty draft", () => {
		// Arrange

		renderCard();
		const box = screen.getByLabelText(
			"What you remember of The forgetting curve",
		);
		fireEvent.focus(box);

		// Act

		fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });

		// Assert

		expect(getRecallFeedback).not.toHaveBeenCalled();
		expect(box).not.toHaveAttribute("readonly");
	});

	it("Should keep the text hidden when the reader clicks inside the card", () => {
		// Arrange

		const { blurText } = renderCard();
		const box = screen.getByLabelText(
			"What you remember of The forgetting curve",
		);
		fireEvent.focus(box);

		// Act

		fireEvent.mouseDown(
			screen.getByRole("region", {
				name: "Recall checkpoint: The forgetting curve",
			}),
		);

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, true);
	});

	it("Should collapse to one line when the reader skips the checkpoint", () => {
		// Arrange

		renderCard();

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Skip" }));

		// Assert

		expect(
			screen.getByText("Recall skipped · since “The forgetting curve”"),
		).toBeInTheDocument();
		expect(
			screen.queryByLabelText(
				"What you remember of The forgetting curve",
			),
		).not.toBeInTheDocument();
	});

	it("Should show nothing when the reader removes a skipped checkpoint", () => {
		// Arrange

		renderCard(setStatus(emptyCheckpointState(), "skipped"));

		// Act

		fireEvent.click(
			screen.getByRole("button", { name: "Remove this checkpoint" }),
		);

		// Assert

		expect(
			screen.queryByRole("region", {
				name: "Recall checkpoint: The forgetting curve",
			}),
		).not.toBeInTheDocument();
	});

	it("Should show the feedback with a way to select a missed passage when the reader asks for AI feedback", async () => {
		// Arrange

		vi.mocked(getRecallFeedback).mockResolvedValue(FEEDBACK);
		renderCard(setDraft(emptyCheckpointState(), "Memory fades fast."));

		// Act

		await act(async () =>
			fireEvent.click(
				screen.getByRole("button", { name: "Next: AI feedback" }),
			),
		);

		// Assert

		expect(getRecallFeedback).toHaveBeenCalledWith(
			expect.objectContaining({
				answer: "Memory fades fast.",
				earlierTries: [],
			}),
		);
		expect(await screen.findByText(FEEDBACK.summary)).toBeInTheDocument();
		expect(screen.getByText("“he measured savings”")).toBeInTheDocument();
		// The panel just opened, and jsdom never ends its collapse transition.
		expect(
			screen.getByRole("button", {
				name: "Select in text to extract →",
				hidden: true,
			}),
		).toBeInTheDocument();
	});

	it("Should keep the picked try in the provider when the reader picks an earlier try", () => {
		// Arrange

		const first = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		const second = finishAttempt(
			setDraft(startAttempt(first), "Memory fades fast."),
		);
		const { setViewedAttempt } = renderCard(second);
		fireEvent.click(screen.getByRole("combobox", { name: "Try" }));

		// Act

		fireEvent.click(screen.getByRole("option", { name: /First try/ }));

		// Assert

		expect(setViewedAttempt).toHaveBeenLastCalledWith(SECTION.key, 0);
	});

	it("Should show the picked try's feedback when the card mounts again", () => {
		// Arrange

		const first = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		const second = finishAttempt(
			setDraft(startAttempt(first), "Memory fades fast."),
		);

		// Act

		renderCard(second, { viewedAttempt: 0 });

		// Assert

		expect(screen.getByRole("combobox", { name: "Try" })).toHaveValue(
			"First try",
		);
		expect(screen.getByText(FEEDBACK.summary)).toBeVisible();
	});

	it("Should open the recall step when AI is off and the try has feedback", () => {
		// Arrange

		const finished = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);

		// Act

		renderCard(finished, { aiAvailable: false });

		// Assert

		expect(
			screen.getByLabelText(`What you remember of ${SECTION.heading}`),
		).toHaveValue("Memory fades.");
	});

	it("Should keep the text hidden when the reader touches outside the card to scroll", () => {
		// Arrange

		const { blurText } = renderCard();
		fireEvent.focus(
			screen.getByLabelText("What you remember of The forgetting curve"),
		);

		// Act

		fireEvent.touchStart(document.body);

		// Assert

		expect(blurText).toHaveBeenLastCalledWith(SECTION.key, true);
	});

	it("Should land on the block its quote is in now when the reader selects a point whose block moved", () => {
		// Arrange

		vi.mocked(landOnBlock).mockReturnValue(() => {});
		const finished = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		const { navigate } = renderCard(finished);
		fireEvent.click(
			screen.getByRole("button", {
				name: "Select in text to extract →",
				hidden: true,
			}),
		);
		// The two blocks before the quote's saved block were deleted since.
		const root = document.createElement("div");
		root.innerHTML = "<p>So he measured savings instead.</p><p>Later</p>";
		const land = navigate.mock.calls[0][1];

		// Act

		land(root, document.createElement("div"));

		// Assert

		expect(navigate).toHaveBeenCalledWith(
			FEEDBACK.points[0].position.split,
			expect.any(Function),
		);
		expect(landOnBlock).toHaveBeenCalledWith(0, expect.any(Function));
	});

	it("Should select a covered point's quote when the reader selects it in the text", () => {
		// Arrange

		vi.mocked(landOnBlock).mockImplementation(
			(block, onLanded) => root => onLanded?.(root.children[block]),
		);
		const covered = {
			...FEEDBACK.points[0],
			kind: "covered" as const,
			position: { split: 1, block: 0 },
		};
		const finished = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			{ ...FEEDBACK, points: [covered] },
		);
		const { navigate } = renderCard(finished);
		fireEvent.click(
			screen.getByRole("button", {
				name: "Select in text →",
				hidden: true,
			}),
		);
		const root = document.createElement("div");
		root.innerHTML = "<p>So he measured savings instead.</p>";
		document.body.append(root);
		const land = navigate.mock.calls[0][1];

		// Act

		land(root, document.createElement("div"));

		// Assert

		expect(window.getSelection()?.toString()).toBe("he measured savings");
		root.remove();
	});

	it("Should put the cursor in the box when the reader tries again", async () => {
		// Arrange

		const finished = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		renderCard(finished);

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		// The collapse shows the step's panel a frame on, and the card focuses after it.
		await act(() => new Promise(resolve => requestAnimationFrame(resolve)));

		// Assert

		expect(
			screen.getByLabelText(`What you remember of ${SECTION.heading}`),
		).toHaveFocus();
	});

	it("Should send earlier tries with their feedback when the reader asks for feedback on a retry", async () => {
		// Arrange

		vi.mocked(getRecallFeedback).mockResolvedValue(FEEDBACK);
		const first = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		renderCard(setDraft(startAttempt(first), "Memory fades fast."));

		// Act

		await act(async () =>
			fireEvent.click(
				screen.getByRole("button", { name: "Next: AI feedback" }),
			),
		);

		// Assert

		expect(getRecallFeedback).toHaveBeenCalledWith(
			expect.objectContaining({
				answer: "Memory fades fast.",
				earlierTries: [{ answer: "Memory fades.", feedback: FEEDBACK }],
			}),
		);
	});

	it("Should show the finishing buttons disabled when the draft is under three words", () => {
		// Arrange

		renderCard(setDraft(emptyCheckpointState(), "k"));

		// Act

		fireEvent.click(screen.getByRole("button", { name: "I'm done" }));
		fireEvent.click(
			screen.getByRole("button", { name: "Next: AI feedback" }),
		);

		// Assert

		expect(
			screen.getByRole("button", { name: "I'm done" }),
		).toHaveAttribute("aria-disabled", "true");
		expect(
			screen.getByRole("button", { name: "Next: AI feedback" }),
		).toHaveAttribute("aria-disabled", "true");
		expect(getRecallFeedback).not.toHaveBeenCalled();
		expect(
			screen.getByLabelText("What you remember of The forgetting curve"),
		).not.toHaveAttribute("readonly");
	});

	it("Should not scroll when the reader picks an earlier try that has feedback", async () => {
		// Arrange

		const first = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		const second = finishAttempt(
			setDraft(startAttempt(first), "Memory fades fast."),
		);
		// On screen, where feedback arriving would scroll to it.
		vi.spyOn(
			HTMLElement.prototype,
			"getBoundingClientRect",
		).mockReturnValue(DOMRect.fromRect({ y: 100, height: 200 }));
		// Its feedback open on the first try; the second has none.
		const { navigate } = renderCard(second, { viewedAttempt: 0 });
		fireEvent.click(screen.getByRole("combobox", { name: "Try" }));
		fireEvent.click(screen.getByRole("option", { name: /Second try/ }));
		fireEvent.click(screen.getByRole("combobox", { name: "Try" }));

		// Act

		fireEvent.click(screen.getByRole("option", { name: /First try/ }));
		await act(() => new Promise(resolve => requestAnimationFrame(resolve)));

		// Assert

		expect(screen.getByRole("combobox", { name: "Try" })).toHaveValue(
			"First try",
		);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should open the recall step when the remembered feedback is no longer offered", () => {
		// Arrange

		const finished = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);

		// Act

		renderCard(finished, { aiAvailable: false, viewedAttempt: 0 });

		// Assert

		expect(
			screen.getByLabelText(`What you remember of ${SECTION.heading}`),
		).toHaveValue("Memory fades.");
	});

	it("Should show the request running and not ask again when the card mounts while its feedback is asked for", () => {
		// Arrange

		renderCard(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			{ feedbackPending: true },
		);

		// Act

		fireEvent.click(
			screen.getByRole("button", { name: "Next: AI feedback" }),
		);

		// Assert

		expect(
			screen.getByRole("button", { name: "Next: AI feedback" }),
		).toHaveAttribute("data-loading");
		expect(getRecallFeedback).not.toHaveBeenCalled();
	});

	it("Should keep a finished try read-only when the reader views it again", () => {
		// Arrange

		const finished = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Memory fades.")),
			0,
			FEEDBACK,
		);
		const { blurText } = renderCard(finished);
		fireEvent.click(screen.getByRole("button", { name: /Your recall/ }));
		const textarea = screen.getByLabelText(
			`What you remember of ${SECTION.heading}`,
		);

		// Act

		fireEvent.focus(textarea);

		// Assert

		expect(textarea).toHaveAttribute("readonly");
		expect(blurText).not.toHaveBeenCalledWith(SECTION.key, true);
	});
});
