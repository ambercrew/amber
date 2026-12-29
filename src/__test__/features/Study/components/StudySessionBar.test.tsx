import { act, screen } from "@testing-library/react";
import { listen } from "@tauri-apps/api/event";
import userEvent from "@testing-library/user-event";
import { ModalsProvider } from "@mantine/modals";
import { Route, Routes } from "react-router";
import StudySessionBar from "../../../../features/Study/components/StudySessionBar";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";
import {
	getCardScheduling,
	previewNextLearningAsset,
	deferLearningAsset,
} from "../../../../api/study/api/studyApi";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { formatRelativeDueDate } from "../../../../utils/formatRelativeDueDate";
import {
	createScheduler,
	scheduleAllRatings,
} from "../../../../features/Study/utils/cardScheduling";
import { CardSchedulingDto } from "../../../../api/study/dto/cardSchedulingDto";
import { Rating } from "../../../../types/study/rating";
import {
	cardGraded,
	sessionAdvanced,
	sessionElementShown,
	sessionLeft,
} from "../../../../stores/study/studyReducer";
import { PRIORITY_CHANGED } from "../../../../types/events/priorityChangedEvent";
import { CARD_MEMORY_STATES_CHANGED_EVENT } from "../../../../api/study/events/cardMemoryStatesChangedEvent";

vi.mock(import("../../../../api/study/api/studyApi.ts"));

const cardElementId = { type: "card" as const, id: "card-1" };
const learningAssetElementId = {
	type: "learningAsset" as const,
	id: "learningAsset-1",
};
const cardQueueItem = { elementId: cardElementId, title: "Card 1" };
const learningAssetQueueItem = {
	elementId: learningAssetElementId,
	title: "LearningAsset 1",
};

const META_FIELDS = {
	parent: null,
	position: "0",
	tags: [],
	createdAt: "2024-01-01T00:00:00Z",
	modifiedAt: "2024-01-01T00:00:00Z",
	nameSource: "manual" as const,
	bibliographicalSourceId: null,
	derivedFrom: null,
};

const cardCurrentElement: AnyElementDto = {
	type: "card",
	data: {
		meta: { elementId: cardElementId, name: "Card 1", ...META_FIELDS },
		content: { type: "basic", front: "Front", back: "Back" },
	},
};

const learningAssetCurrentElement: AnyElementDto = {
	type: "learningAsset",
	data: {
		meta: {
			elementId: learningAssetElementId,
			name: "LearningAsset 1",
			...META_FIELDS,
		},
		type: "extracted",
		readPoint: { split: 0, block: 0 },
		intervalMultiplier: 1.2,
	},
};

const BASE_STUDY_STATE = {
	status: "studying" as const,
	totalCount: 1,
	shownAt: null,
	counts: { cards: 0, learningAssets: 0, extracts: 0, finished: 0 },
	summary: null,
	studyScope: null,
	daysAhead: null,
	away: false,
	timedElementId: null,
	timeSpent: {},
	startedAt: null,
	resume: null,
};

function elementsStateFor(currentElement: AnyElementDto) {
	return {
		tree: [],
		isLoading: false,
		error: null,
		currentElement,
		zoomOwnedByCurrentView: false,
	};
}

function inMs(offsetMs: number): string {
	return new Date(Date.now() + offsetMs).toISOString();
}

// A brand new card under the default profile: ts-fsrs schedules it through its
// learning steps. The exact intervals are covered by the cardScheduling tests.
const CARD_SCHEDULING: CardSchedulingDto = {
	review: {
		cardId: cardElementId.id,
		due: inMs(0),
		stability: 0,
		stabilityFast: 0,
		difficulty: 0,
		reps: 0,
		lapses: 0,
		state: "new",
		lastReviewed: null,
		scheduledDays: 0,
		learningSteps: 0,
	},
	profile: {
		id: "profile-1",
		createdAt: "2024-01-01T00:00:00Z",
		modifiedAt: "2024-01-01T00:00:00Z",
		name: "Default",
		isDefault: true,
		desiredRetention: 0.9,
		fsrsParams: [],
		learningSteps: [],
		relearningSteps: [],
		learningAssetSchedule: {
			initialIntervalMultiplier: 1.2,
			initialIntervalDays: 1,
			minIntervalDays: 1,
		},
		extractSchedule: {
			initialIntervalMultiplier: 1.2,
			initialIntervalDays: 1,
			minIntervalDays: 1,
		},
		maximumIntervalDays: 36500,
		newCardsPerDay: 20,
		leechThreshold: 8,
		leechAction: "tagOnly",
		cardInitialIntervalDays: 1,
		buryNewSiblings: false,
		buryReviewSiblings: false,
		recallEnabled: true,
		recallHeadingLevel: 2,
		recallMinWords: 200,
		priorityInheritancePolicy: {
			placement: { type: "aboveParent" },
			ceilingPercentile: null,
		},
	},
};

describe("StudySessionBar", () => {
	it("Should show a due date preview in each rating button's tooltip once the preview loads", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(getCardScheduling).mockResolvedValue(CARD_SCHEDULING);
		const scheduled = scheduleAllRatings(
			await createScheduler(CARD_SCHEDULING.profile),
			CARD_SCHEDULING.review,
			new Date(),
		);

		// Act

		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem],
						timedElementId: cardElementId,
						cardPhase: "answer",
					},
					elements: elementsStateFor(cardCurrentElement),
				},
			},
		);

		// Assert

		const buttonsByRating: [string, Rating][] = [
			["Again", "again"],
			["Hard", "hard"],
			["Good", "good"],
			["Easy", "easy"],
		];
		for (const [name, rating] of buttonsByRating) {
			await user.hover(screen.getByRole("button", { name }));
			expect(
				await screen.findByText(
					formatRelativeDueDate(scheduled[rating].due),
					{ exact: false },
				),
			).toBeInTheDocument();
			await user.unhover(screen.getByRole("button", { name }));
		}
	});

	it("Should keep the rating buttons' preview without reloading it when the card is graded", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(getCardScheduling).mockResolvedValue(CARD_SCHEDULING);
		const { store } = renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem],
						timedElementId: cardElementId,
						cardPhase: "answer",
					},
					elements: elementsStateFor(cardCurrentElement),
				},
			},
		);
		await user.hover(screen.getByRole("button", { name: "Good" }));
		expect(await screen.findByText(/In /)).toBeInTheDocument();

		// Act

		act(() => {
			store.dispatch(cardGraded());
		});

		// Assert

		expect(screen.getByText(/In /)).toBeInTheDocument();
		expect(getCardScheduling).toHaveBeenCalledTimes(1);
	});

	it("Should reload the rating buttons' preview when a requeued card is shown again", async () => {
		// Arrange

		vi.mocked(getCardScheduling).mockResolvedValue(CARD_SCHEDULING);
		const { store } = renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem],
						timedElementId: cardElementId,
						cardPhase: "answer",
					},
					elements: elementsStateFor(cardCurrentElement),
				},
			},
		);
		await act(async () => {});

		// Act

		act(() => {
			store.dispatch(
				sessionAdvanced({
					completedElementId: null,
					nextElementId: cardElementId,
				}),
			);
		});
		await act(async () => {});

		// Assert

		expect(getCardScheduling).toHaveBeenCalledTimes(2);
	});

	it("Should reload the rating buttons' preview when the user returns to the card", async () => {
		// Arrange

		vi.mocked(getCardScheduling).mockResolvedValue(CARD_SCHEDULING);
		const { store } = renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem],
						timedElementId: cardElementId,
						cardPhase: "answer",
					},
					elements: elementsStateFor(cardCurrentElement),
				},
			},
		);
		await act(async () => {});
		act(() => {
			store.dispatch(sessionLeft());
		});

		// Act

		act(() => {
			store.dispatch(sessionElementShown({ elementId: cardElementId }));
		});
		await act(async () => {});

		// Assert

		expect(getCardScheduling).toHaveBeenCalledTimes(2);
	});

	it("Should reload the rating buttons' preview when cards' memory states are rebuilt", async () => {
		// Arrange

		vi.mocked(getCardScheduling).mockResolvedValue(CARD_SCHEDULING);
		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem],
						timedElementId: cardElementId,
						cardPhase: "answer",
					},
					elements: elementsStateFor(cardCurrentElement),
				},
			},
		);
		await act(async () => {});
		const calls = vi
			.mocked(listen)
			.mock.calls.filter(
				([name]) => name === CARD_MEMORY_STATES_CHANGED_EVENT,
			);
		const handler = calls[calls.length - 1]?.[1];

		// Act

		act(() => {
			handler?.({
				event: CARD_MEMORY_STATES_CHANGED_EVENT,
				id: 0,
				payload: null,
			});
		});
		await act(async () => {});

		// Assert

		expect(getCardScheduling).toHaveBeenCalledTimes(2);
	});

	it("Should not show a due date preview in the rating buttons' tooltips before the preview loads", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(getCardScheduling).mockReturnValue(
			new Promise(() => {
				// Never resolves; asserting the pre-load state.
			}),
		);

		// Act

		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem],
						timedElementId: cardElementId,
						cardPhase: "answer",
					},
					elements: elementsStateFor(cardCurrentElement),
				},
			},
		);

		// Assert

		const againButton = screen.getByRole("button", { name: "Again" });
		expect(againButton).toBeVisible();
		await user.hover(againButton);
		expect(await screen.findByRole("tooltip")).toHaveTextContent("(1)");
		expect(screen.queryByText(/In \d/)).not.toBeInTheDocument();
	});

	it("Should preview the next due date again when a priority changes", async () => {
		// Arrange

		vi.mocked(previewNextLearningAsset).mockResolvedValue(inMs(0));
		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem],
						timedElementId: learningAssetElementId,
						cardPhase: "question",
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);
		await act(async () => {});
		vi.mocked(previewNextLearningAsset).mockClear();

		// Act

		await act(async () => {
			window.dispatchEvent(new Event(PRIORITY_CHANGED));
		});

		// Assert

		expect(previewNextLearningAsset).toHaveBeenCalledWith(
			learningAssetElementId,
		);
	});

	it("Should show a due date preview in the Next button's tooltip once the preview loads", async () => {
		// Arrange

		const user = userEvent.setup();
		const due = inMs(2 * 24 * 3_600_000);
		vi.mocked(previewNextLearningAsset).mockResolvedValue(due);

		// Act

		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem],
						timedElementId: learningAssetElementId,
						cardPhase: "question",
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);
		await user.hover(screen.getByRole("button", { name: "Next" }));

		// Assert

		expect(
			await screen.findByText(formatRelativeDueDate(due), {
				exact: false,
			}),
		).toBeInTheDocument();
	});

	it("Should not show a due date preview in the Finish button's tooltip", async () => {
		// Arrange

		const user = userEvent.setup();
		const due = inMs(2 * 24 * 3_600_000);
		vi.mocked(previewNextLearningAsset).mockResolvedValue(due);

		// Act

		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem],
						timedElementId: learningAssetElementId,
						cardPhase: "question",
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);
		await user.hover(screen.getByRole("button", { name: "Finish" }));

		// Assert

		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip).not.toHaveTextContent(formatRelativeDueDate(due));
		expect(tooltip).toHaveTextContent("Won't repeat (F)");
	});

	it("Should show nothing when editing even though the viewed element is in the preview queue", () => {
		// Arrange

		const preloadedState = {
			study: {
				...BASE_STUDY_STATE,
				status: "editing" as const,
				queue: [learningAssetQueueItem],
				cardPhase: "question" as const,
			},
			elements: elementsStateFor(learningAssetCurrentElement),
		};

		// Act

		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{ preloadedState },
		);

		// Assert

		expect(
			screen.queryByRole("button", { name: "Next" }),
		).not.toBeInTheDocument();
	});

	it("Should offer to return to or end the session when the user is away", () => {
		// Arrange

		const preloadedState = {
			study: {
				...BASE_STUDY_STATE,
				queue: [learningAssetQueueItem],
				cardPhase: "question" as const,
				away: true,
				timedElementId: learningAssetElementId,
			},
			elements: elementsStateFor(learningAssetCurrentElement),
		};

		// Act

		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{ preloadedState },
		);

		// Assert

		expect(screen.getByRole("button", { name: "Return" })).toBeVisible();
		expect(
			screen.getByRole("button", { name: "End session" }),
		).toBeVisible();
		expect(
			screen.queryByRole("button", { name: "Next" }),
		).not.toBeInTheDocument();
	});

	it("Should go back to the element left when Return is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem],
						cardPhase: "question",
						away: true,
						timedElementId: learningAssetElementId,
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Return" }));

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/learningAsset/learningAsset-1",
		);
	});

	it("Should offer to review a queued element visited from elsewhere and switch to it when Review is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(previewNextLearningAsset).mockResolvedValue(inMs(0));
		const { store } = renderWithProviders(
			<ModalsProvider>
				<Routes>
					<Route path=":type/:id" element={<StudySessionBar />} />
				</Routes>
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [cardQueueItem, learningAssetQueueItem],
						totalCount: 2,
						cardPhase: "question",
						away: true,
						timedElementId: cardElementId,
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
				memoryRouterProps: {
					initialEntries: ["/learningAsset/learningAsset-1"],
				},
			},
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Review" }));

		// Assert

		const { study } = store.getState();
		expect(study.away).toBe(false);
		expect(study.timedElementId).toEqual(learningAssetElementId);
		expect(screen.getByRole("button", { name: "Next" })).toBeVisible();
	});

	it("Should not offer Review when the visited element isn't in the queue", () => {
		// Arrange

		const preloadedState = {
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem],
				cardPhase: "question" as const,
				away: true,
				timedElementId: cardElementId,
			},
			elements: elementsStateFor(learningAssetCurrentElement),
		};

		// Act

		renderWithProviders(
			<ModalsProvider>
				<Routes>
					<Route path=":type/:id" element={<StudySessionBar />} />
				</Routes>
			</ModalsProvider>,
			{
				preloadedState,
				memoryRouterProps: {
					initialEntries: ["/learningAsset/learningAsset-1"],
				},
			},
		);

		// Assert

		expect(screen.getByRole("button", { name: "Return" })).toBeVisible();
		expect(
			screen.queryByRole("button", { name: "Review" }),
		).not.toBeInTheDocument();
	});

	it("Should not defer and explain why when the element under review is the only one queued", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(previewNextLearningAsset).mockResolvedValue(inMs(0));
		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem],
						timedElementId: learningAssetElementId,
						cardPhase: "question",
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);
		const laterButton = screen.getByRole("button", { name: "Later" });

		// Act

		await user.click(laterButton);
		await user.keyboard("l");

		// Assert

		expect(laterButton).toHaveAttribute("aria-disabled", "true");
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"Nothing else is due to move it behind",
		);
		expect(deferLearningAsset).not.toHaveBeenCalled();
	});

	it("Should defer when another element is queued", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(previewNextLearningAsset).mockResolvedValue(inMs(0));
		vi.mocked(deferLearningAsset).mockReturnValue(
			new Promise(() => {
				// Never resolves, so the session doesn't advance.
			}),
		);
		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem, cardQueueItem],
						timedElementId: learningAssetElementId,
						cardPhase: "question",
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Later" }));

		// Assert

		expect(deferLearningAsset).toHaveBeenCalledWith(learningAssetElementId);
	});

	it("Should defer when L is pressed and another element is queued", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(previewNextLearningAsset).mockResolvedValue(inMs(0));
		vi.mocked(deferLearningAsset).mockReturnValue(
			new Promise(() => {
				// Never resolves, so the session doesn't advance.
			}),
		);
		renderWithProviders(
			<ModalsProvider>
				<StudySessionBar />
			</ModalsProvider>,
			{
				preloadedState: {
					study: {
						...BASE_STUDY_STATE,
						queue: [learningAssetQueueItem, cardQueueItem],
						timedElementId: learningAssetElementId,
						cardPhase: "question",
					},
					elements: elementsStateFor(learningAssetCurrentElement),
				},
			},
		);

		// Act

		await user.keyboard("l");

		// Assert

		expect(deferLearningAsset).toHaveBeenCalledWith(learningAssetElementId);
	});
});
