import { elementRequested } from "../../../stores/requestedElement/requestedElementReducer";
import {
	loadDaysAhead,
	saveDaysAhead,
} from "../../../stores/study/daysAheadStorage";
import { notifications } from "@mantine/notifications";
import { NavigateFunction } from "react-router";
import {
	RootState,
	setupStore as setupPlainStore,
} from "../../../stores/store";
import {
	addNewlyDueElementsAction,
	changeSessionSettingsAction,
	finishLearningAssetAction,
	gradeCardAction,
	applyScheduleChangeAction,
	dropSessionElementsAction,
	nextLearningAssetAction,
	deferLearningAssetAction,
	sessionRouteChangedAction,
	startStudySession,
	stopStudySessionAction,
} from "../../../stores/study/studyActions";
import {
	selectStudyCurrentElement,
	selectStudyIndex,
	selectStudySessionElement,
} from "../../../stores/study/studySelectors";
import { STUDY_SESSION_FINISHED } from "../../../types/events/studySessionFinishedEvent";
import { REVIEW_NAVIGATION_STATE } from "../../../types/study/reviewNavigationState";
import {
	sessionElementShown,
	StudyState,
	studyScopeChanged,
} from "../../../stores/study/studyReducer";
import { StudyScopeDto } from "../../../api/study/dto/studyScopeDto";
import {
	finishLearningAsset,
	getCardReview,
	getDueElements,
	getLearningAssetReview,
	registerCardReview,
	nextLearningAsset,
	deferLearningAsset,
} from "../../../api/study/api/studyApi";
import {
	elementExists,
	getElementById,
} from "../../../api/elements/api/elementsApi";
import { DueElementDto } from "../../../api/study/dto/dueElementDto";
import { AnyElementDto } from "../../../api/elements/dto/anyElementDto";
import { ElementId } from "../../../types/elements/elementId";
import { ElementsState } from "../../../stores/elements/elementsReducer";
import { CardReviewDto } from "../../../api/study/dto/cardReviewDto";
import { RegisteredCardReviewDto } from "../../../api/study/dto/registeredCardReviewDto";
import { LearningAssetReviewDto } from "../../../api/study/dto/learningAssetReviewDto";

vi.mock(import("../../../api/study/api/studyApi.ts"));
vi.mock(import("../../../api/elements/api/elementsApi.ts"));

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

function cardQueueItem(id: string): DueElementDto {
	return { elementId: { type: "card", id }, title: `Card ${id}` };
}

function learningAssetQueueItem(id: string): DueElementDto {
	return {
		elementId: { type: "learningAsset", id },
		title: `LearningAsset ${id}`,
	};
}

function extractQueueItem(id: string): DueElementDto {
	return {
		elementId: { type: "extract", id },
		title: `Extract ${id}`,
	};
}

function cardElement(id: string): AnyElementDto {
	return {
		type: "card",
		data: {
			meta: {
				elementId: { type: "card", id },
				name: `Card ${id}`,
				...META_FIELDS,
			},
			content: { type: "basic", front: "Front", back: "Back" },
		},
	};
}

function learningAssetElement(id: string): AnyElementDto {
	return {
		type: "learningAsset",
		data: {
			meta: {
				elementId: { type: "learningAsset", id },
				name: `LearningAsset ${id}`,
				...META_FIELDS,
			},
			type: "extracted",
			readPoint: { split: 0, block: 0 },
			intervalMultiplier: 1.2,
		},
	};
}

function extractElement(id: string): AnyElementDto {
	return {
		type: "extract",
		data: {
			meta: {
				elementId: { type: "extract", id },
				name: `Extract ${id}`,
				...META_FIELDS,
			},
			content: "Content",
			intervalMultiplier: 1.2,
		},
	};
}

function elementFor(elementId: ElementId): AnyElementDto {
	switch (elementId.type) {
		case "card":
			return cardElement(elementId.id);
		case "extract":
			return extractElement(elementId.id);
		case "learningAsset":
			return learningAssetElement(elementId.id);
		case "folder":
			throw new Error("Folders are never part of a study queue");
	}
}

function makeCardReview(due: string): CardReviewDto {
	return {
		cardId: "1",
		due,
		stability: 1,
		stabilityFast: 1,
		difficulty: 1,
		reps: 1,
		lapses: 0,
		state: "review",
		lastReviewed: null,
		scheduledDays: 1,
		learningSteps: 0,
	};
}

// The review the caller schedules with ts-fsrs before dispatching; the action
// only forwards it, so its contents don't affect these tests.
function registered(
	review: CardReviewDto,
	outcome: Partial<RegisteredCardReviewDto> = {},
): RegisteredCardReviewDto {
	return { review, leeched: false, suspended: false, ...outcome };
}

const SCHEDULED_REVIEW = makeCardReview("2024-02-01T00:00:00Z");

const LEARNING_ASSET_REVIEW: LearningAssetReviewDto = {
	elementId: { type: "learningAsset", id: "1" },
	due: "2024-02-01T00:00:00Z",
	intervalDays: 1,
	lastReviewed: "2024-01-01T00:00:00Z",
	finishedAt: null,
};

const BASE_STUDY_STATE: StudyState = {
	status: "studying",
	queue: [],
	totalCount: 0,
	cardPhase: "question",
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

// A running session reviews the element on screen, unless the test picks one.
function setupStore(preloadedState?: Partial<RootState>) {
	const study = preloadedState?.study;
	const shown = preloadedState?.elements?.currentElement?.data.meta.elementId;
	if (!study || study.timedElementId || !shown)
		return setupPlainStore(preloadedState);
	return setupPlainStore({
		...preloadedState,
		study: { ...study, timedElementId: shown },
	});
}

function elementsStateFor(currentElement: AnyElementDto): ElementsState {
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

const IN_TWO_DAYS = () => inMs(2 * 24 * 3_600_000);
const IN_ONE_MINUTE = () => inMs(60_000);

describe("startStudySession", () => {
	it("Should not start a session when there are no due elements", async () => {
		// Arrange

		vi.mocked(getDueElements).mockResolvedValue([]);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore();

		// Act

		const started = await store.dispatch(startStudySession(navigate));

		// Assert

		expect(started).toBe(false);
		expect(store.getState().study.status).toBe("editing");
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should start a session and navigate to the first due element", async () => {
		// Arrange

		const queue = [cardQueueItem("1"), learningAssetQueueItem("2")];
		vi.mocked(getDueElements).mockResolvedValue(queue);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore();

		// Act

		const started = await store.dispatch(startStudySession(navigate));

		// Assert

		expect(started).toBe(true);
		expect(store.getState().study.status).toBe("studying");
		expect(store.getState().study.queue).toEqual(queue);
		expect(navigate).toHaveBeenCalledWith("/card/1", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});
});

describe("startStudySession ahead", () => {
	it("Should study ahead when a reach was chosen", async () => {
		// Arrange

		vi.mocked(getDueElements).mockResolvedValue([cardQueueItem("1")]);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				status: "editing",
				daysAhead: 1,
			},
		});

		// Act

		await store.dispatch(startStudySession(navigate));

		// Assert

		expect(getDueElements).toHaveBeenCalledWith({
			studyScope: null,
			daysAhead: 1,
		});
	});
});

describe("addNewlyDueElementsAction", () => {
	it("Should ask only for what's due when the session studies ahead", async () => {
		// Arrange

		vi.mocked(getDueElements).mockResolvedValue([]);
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [{ ...cardQueueItem("1"), aheadOf: IN_TWO_DAYS() }],
			},
		});

		// Act

		await store.dispatch(addNewlyDueElementsAction());

		// Assert

		expect(getDueElements).toHaveBeenCalledWith({
			studyScope: null,
			daysAhead: null,
		});
	});

	it("Should add only what matches the new scope when it changed while fetching", async () => {
		// Arrange

		const scope: StudyScopeDto = {
			type: "savedQuery",
			savedQueryId: "saved-query-1",
		};
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
		});
		vi.mocked(getDueElements).mockImplementation(({ studyScope }) => {
			if (studyScope) return Promise.resolve([cardQueueItem("inside")]);
			store.dispatch(studyScopeChanged(scope));
			return Promise.resolve([cardQueueItem("outside")]);
		});

		// Act

		await store.dispatch(addNewlyDueElementsAction());

		// Assert

		expect(
			store.getState().study.queue.map(item => item.elementId.id),
		).toEqual(["1", "inside"]);
	});
});

describe("gradeCardAction", () => {
	it("Should remove the graded card and move forward to the next element", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "good", navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.counts.cards).toBe(1);
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2", "3"]);
		expect(navigate).toHaveBeenCalledWith("/card/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should load the next element into currentElement, and never leave currentElement unmatched against the queue while advancing", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		vi.mocked(elementExists).mockResolvedValue(true);
		vi.mocked(getElementById).mockImplementation(id =>
			Promise.resolve(elementFor(id)),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		const statesSeen: RootState[] = [];
		store.subscribe(() => statesSeen.push(store.getState()));

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "good", navigate),
		);

		// Assert

		expect(store.getState().elements.currentElement).toEqual(
			cardElement("2"),
		);
		for (const state of statesSeen) {
			if (
				state.study.status === "studying" &&
				state.study.queue.length > 0
			) {
				expect(selectStudyIndex(state)).not.toBe(-1);
				expect(selectStudyCurrentElement(state)).not.toBeNull();
			}
		}
	});

	it("Should make the next element the one under review in the same tick as it's shown", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		vi.mocked(elementExists).mockResolvedValue(true);
		vi.mocked(getElementById).mockImplementation(id =>
			Promise.resolve(elementFor(id)),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [learningAssetQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// A render would follow in a microtask, so that's when the state must agree.
		const underReviewWhenShown: (ElementId | null)[] = [];
		let shown = store.getState().elements.currentElement;
		store.subscribe(() => {
			const current = store.getState().elements.currentElement;
			if (current === shown) return;
			shown = current;
			queueMicrotask(() =>
				underReviewWhenShown.push(
					selectStudySessionElement(store.getState()),
				),
			);
		});

		// Act

		await store.dispatch(
			nextLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		expect(underReviewWhenShown).toEqual([{ type: "card", id: "2" }]);
	});

	it("Should not fire STUDY_SESSION_FINISHED when other elements remain in the queue", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(cardElement("1")),
		});
		const listener = vi.fn();
		window.addEventListener(STUDY_SESSION_FINISHED, listener);

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "good", navigate),
		);

		// Assert

		expect(listener).not.toHaveBeenCalled();
		window.removeEventListener(STUDY_SESSION_FINISHED, listener);
	});

	it("Should requeue the card instead of removing it when due again within the session horizon", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_ONE_MINUTE())),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const queue = Array.from({ length: 10 }, (_, i) =>
			cardQueueItem(`${i}`),
		);
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue },
			elements: elementsStateFor(cardElement("0")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("0", SCHEDULED_REVIEW, "again", navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue).toHaveLength(10);
		expect(state.queue.map(item => item.elementId.id)).toContain("0");
		expect(navigate).toHaveBeenCalledWith("/card/1", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should remove the card and advance once when the grade suspends it as a leech", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_ONE_MINUTE()), {
				leeched: true,
				suspended: true,
			}),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "again", navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2", "3"]);
		expect(navigate).toHaveBeenCalledTimes(1);
		expect(navigate).toHaveBeenCalledWith("/card/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should reload the card when its grade makes it a leech and ends the session", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS()), { leeched: true }),
		);
		vi.mocked(elementExists).mockResolvedValue(true);
		vi.mocked(getElementById).mockImplementation(id =>
			Promise.resolve(elementFor(id)),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "again", navigate),
		);

		// Assert

		expect(getElementById).toHaveBeenCalledWith({ type: "card", id: "1" });
	});

	it("Should wrap around to the front of the queue when the last element is completed and others remain", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
			},
			elements: elementsStateFor(cardElement("3")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("3", SCHEDULED_REVIEW, "good", navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1", "2"]);
		expect(navigate).toHaveBeenCalledWith("/card/1", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should end the session and set the summary once the last pending element is completed", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "good", navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.status).toBe("editing");
		expect(state.queue).toEqual([]);
		expect(state.summary).toEqual({
			cards: 1,
			learningAssets: 0,
			extracts: 0,
			finished: 0,
			endedEarly: false,
			durationMs: 0,
		});
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should fire STUDY_SESSION_FINISHED once the last pending element is completed", async () => {
		// Arrange

		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("1")),
		});
		const listener = vi.fn();
		window.addEventListener(STUDY_SESSION_FINISHED, listener);

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "good", navigate),
		);

		// Assert

		expect(listener).toHaveBeenCalledTimes(1);
		window.removeEventListener(STUDY_SESSION_FINISHED, listener);
	});
});

describe("changeSessionSettingsAction", () => {
	it("Should replace what's left of a running session with what now matches", async () => {
		// Arrange

		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				totalCount: 2,
			},
			elements: elementsStateFor(cardElement("1")),
		});
		const scope = { type: "savedQuery" as const, savedQueryId: "q" };
		vi.mocked(getDueElements).mockResolvedValue([
			cardQueueItem("3"),
			cardQueueItem("1"),
		]);

		// Act

		await store.dispatch(changeSessionSettingsAction(scope, 3, vi.fn()));

		// Assert

		const { queue, studyScope, daysAhead } = store.getState().study;
		expect(getDueElements).toHaveBeenLastCalledWith({
			studyScope: scope,
			daysAhead: 3,
		});
		expect(queue).toEqual([cardQueueItem("1"), cardQueueItem("3")]);
		expect(studyScope).toEqual(scope);
		expect(daysAhead).toBe(3);
	});

	it("Should move on from the element under review when it no longer matches", async () => {
		// Arrange

		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				totalCount: 2,
			},
			elements: elementsStateFor(cardElement("1")),
		});
		vi.mocked(getDueElements).mockResolvedValue([cardQueueItem("2")]);
		vi.mocked(getElementById).mockResolvedValue(cardElement("2"));
		const navigate = vi.fn();

		// Act

		await store.dispatch(changeSessionSettingsAction(null, null, navigate));

		// Assert

		expect(store.getState().study.queue).toEqual([cardQueueItem("2")]);
		expect(selectStudySessionElement(store.getState())).toEqual({
			type: "card",
			id: "2",
		});
		expect(navigate).toHaveBeenCalledTimes(1);
	});

	it("Should keep a failed card under review when it no longer matches", async () => {
		// Arrange

		const failed = { ...cardQueueItem("1"), requeued: true };
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [failed], totalCount: 1 },
			elements: elementsStateFor(cardElement("1")),
		});
		vi.mocked(getDueElements).mockResolvedValue([]);

		// Act

		await store.dispatch(changeSessionSettingsAction(null, null, vi.fn()));

		// Assert

		expect(store.getState().study.queue).toEqual([failed]);
	});

	it("Should end the session when nothing matches", async () => {
		// Arrange

		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1")],
				totalCount: 1,
			},
			elements: elementsStateFor(cardElement("1")),
		});
		vi.mocked(getDueElements).mockResolvedValue([]);

		// Act

		await store.dispatch(changeSessionSettingsAction(null, null, vi.fn()));

		// Assert

		expect(store.getState().study.status).toBe("editing");
	});

	it("Should leave a running session as it was when fetching fails", async () => {
		// Arrange

		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("1")),
		});
		const before = store.getState().study;
		vi.mocked(getDueElements).mockRejectedValue("failed");

		// Act

		const change = store.dispatch(
			changeSessionSettingsAction(null, 3, vi.fn()),
		);

		// Assert

		await expect(change).rejects.toBe("failed");
		expect(store.getState().study).toEqual(before);
	});

	it("Should end the session when nothing is left and the element under review is gone", async () => {
		// Arrange

		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				away: true,
				queue: [cardQueueItem("1")],
				totalCount: 1,
			},
		});
		vi.mocked(getDueElements).mockResolvedValue([]);

		// Act

		await store.dispatch(changeSessionSettingsAction(null, null, vi.fn()));

		// Assert

		expect(store.getState().study.status).toBe("editing");
	});
});

describe("stopStudySessionAction", () => {
	it("Should reset the session state, keep the queue and fire STUDY_SESSION_FINISHED", () => {
		// Arrange

		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
			},
		});
		const listener = vi.fn();
		window.addEventListener(STUDY_SESSION_FINISHED, listener);

		// Act

		store.dispatch(stopStudySessionAction());

		// Assert

		expect(store.getState().study.status).toBe("editing");
		expect(store.getState().study.queue).toHaveLength(2);
		expect(listener).toHaveBeenCalledTimes(1);
		window.removeEventListener(STUDY_SESSION_FINISHED, listener);
	});
});

describe("remembering the days ahead", () => {
	beforeEach(() => window.localStorage.clear());

	it("Should remember them for a restart when they are chosen", async () => {
		// Arrange

		const store = setupStore();

		// Act

		await store.dispatch(changeSessionSettingsAction(null, 3, vi.fn()));

		// Assert

		expect(loadDaysAhead()).toBe(3);
	});

	it("Should forget them when the session is ended", () => {
		// Arrange

		saveDaysAhead(3);
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
		});

		// Act

		store.dispatch(stopStudySessionAction());

		// Assert

		expect(loadDaysAhead()).toBeNull();
	});

	it("Should forget them when the session's last element is completed", async () => {
		// Arrange

		saveDaysAhead(3);
		vi.mocked(registerCardReview).mockResolvedValue(
			registered(makeCardReview(IN_TWO_DAYS())),
		);
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			gradeCardAction("1", SCHEDULED_REVIEW, "good", vi.fn()),
		);

		// Assert

		expect(loadDaysAhead()).toBeNull();
	});
});

describe("nextLearningAssetAction", () => {
	it("Should increment the learning asset count and advance to the next element", async () => {
		// Arrange

		vi.mocked(nextLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
				],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(
			nextLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		const state = store.getState().study;
		expect(state.counts.learningAssets).toBe(1);
		expect(state.counts.extracts).toBe(0);
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2"]);
		expect(navigate).toHaveBeenCalledWith("/learningAsset/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should send the time spent reading when advancing a learning asset", async () => {
		// Arrange

		vi.mocked(nextLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
				],
				shownAt: Date.now() - 5000,
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(
			nextLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		const durationMs = vi.mocked(nextLearningAsset).mock.lastCall?.[1];
		expect(durationMs).toBeGreaterThanOrEqual(5000);
	});

	it("Should send the time from an earlier visit too when a learning asset left before is advanced", async () => {
		// Arrange

		vi.mocked(nextLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
				],
				shownAt: Date.now() - 5000,
				timedElementId: { type: "learningAsset", id: "1" },
				timeSpent: { "learningAsset:2": 30_000 },
			},
			elements: elementsStateFor(learningAssetElement("2")),
		});
		store.dispatch(
			sessionElementShown({
				elementId: { type: "learningAsset", id: "2" },
			}),
		);

		// Act

		await store.dispatch(
			nextLearningAssetAction(
				{ type: "learningAsset", id: "2" },
				navigate,
			),
		);

		// Assert

		const durationMs = vi.mocked(nextLearningAsset).mock.lastCall?.[1];
		expect(durationMs).toBeGreaterThanOrEqual(30_000);
		expect(durationMs).toBeLessThan(35_000);
	});

	it("Should send zero time spent when the clock moved back since the element was shown", async () => {
		// Arrange

		vi.mocked(nextLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
				],
				shownAt: Date.now() + 60_000,
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(
			nextLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		expect(vi.mocked(nextLearningAsset).mock.lastCall?.[1]).toBe(0);
	});

	it("Should increment the extract count instead of the learning asset count when advancing an extract", async () => {
		// Arrange

		vi.mocked(nextLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [extractQueueItem("1"), extractQueueItem("2")],
			},
			elements: elementsStateFor(extractElement("1")),
		});

		// Act

		await store.dispatch(
			nextLearningAssetAction({ type: "extract", id: "1" }, navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.counts.extracts).toBe(1);
		expect(state.counts.learningAssets).toBe(0);
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2"]);
		expect(navigate).toHaveBeenCalledWith("/extract/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});
});

describe("deferLearningAssetAction", () => {
	it("Should move the deferred learning asset to the end of the queue and advance without incrementing any counts", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
					learningAssetQueueItem("3"),
				],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(
			deferLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual([
			"2",
			"3",
			"1",
		]);
		expect(state.counts.learningAssets).toBe(0);
		expect(state.counts.finished).toBe(0);
		expect(deferLearningAsset).toHaveBeenCalledWith({
			type: "learningAsset",
			id: "1",
		});
		expect(navigate).toHaveBeenCalledWith("/learningAsset/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should keep the session active and revisit the same element when deferring the only learning asset in the queue", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [learningAssetQueueItem("1")],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(
			deferLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		const state = store.getState().study;
		expect(state.status).toBe("studying");
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1"]);
		expect(navigate).toHaveBeenCalledWith("/learningAsset/1", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should wrap around to the front of the queue when the last learning asset in the queue is deferred", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
					learningAssetQueueItem("3"),
				],
			},
			elements: elementsStateFor(learningAssetElement("3")),
		});

		// Act

		await store.dispatch(
			deferLearningAssetAction(
				{ type: "learningAsset", id: "3" },
				navigate,
			),
		);

		// Assert

		expect(navigate).toHaveBeenCalledWith("/learningAsset/1", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});
});

describe("finishLearningAssetAction", () => {
	it("Should increment the finished count and advance to the next element", async () => {
		// Arrange

		vi.mocked(finishLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					learningAssetQueueItem("2"),
				],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(
			finishLearningAssetAction(
				{ type: "learningAsset", id: "1" },
				navigate,
			),
		);

		// Assert

		const state = store.getState().study;
		expect(state.counts.finished).toBe(1);
		expect(state.counts.learningAssets).toBe(1);
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2"]);
		expect(navigate).toHaveBeenCalledWith("/learningAsset/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should include the finished element in the session summary when it is the last element in the queue", async () => {
		// Arrange

		vi.mocked(finishLearningAsset).mockResolvedValue(LEARNING_ASSET_REVIEW);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [extractQueueItem("1")],
			},
			elements: elementsStateFor(extractElement("1")),
		});

		// Act

		await store.dispatch(
			finishLearningAssetAction({ type: "extract", id: "1" }, navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.status).toBe("editing");
		expect(state.summary).toEqual({
			cards: 0,
			learningAssets: 0,
			extracts: 1,
			finished: 1,
			endedEarly: false,
			durationMs: 0,
		});
	});
});

describe("applyScheduleChangeAction", () => {
	it("Should keep an element studied ahead when its due date hasn't changed", async () => {
		// Arrange

		const due = IN_TWO_DAYS();
		vi.mocked(getCardReview).mockResolvedValue(makeCardReview(due));
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					{ ...cardQueueItem("1"), aheadOf: due },
					cardQueueItem("2"),
				],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const { queue } = store.getState().study;
		expect(queue.map(item => item.elementId.id)).toEqual(["1", "2"]);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should drop an element studied ahead when its due date was moved", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(IN_TWO_DAYS()),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					{ ...cardQueueItem("1"), aheadOf: "2020-01-01T00:00:00Z" },
					cardQueueItem("2"),
				],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const { queue } = store.getState().study;
		expect(queue.map(item => item.elementId.id)).toEqual(["2"]);
	});

	it("Should drop a visited queued element without moving on when it was rescheduled while away", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(IN_TWO_DAYS()),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				totalCount: 2,
				away: true,
				timedElementId: { type: "card", id: "1" },
			},
			elements: elementsStateFor(cardElement("2")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1"]);
		expect(state.totalCount).toBe(1);
		expect(state.timedElementId).toEqual({ type: "card", id: "1" });
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should keep a visited queued element when it's still due within the session while away", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(IN_ONE_MINUTE()),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				away: true,
				timedElementId: { type: "card", id: "1" },
			},
			elements: elementsStateFor(cardElement("2")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1", "2"]);
	});

	it("Should drop the current element and move forward when it was rescheduled beyond the session", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(IN_TWO_DAYS()),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2"]);
		expect(navigate).toHaveBeenCalledWith("/card/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should keep the current element in the queue but move on when it was rescheduled within the session", async () => {
		// Arrange

		vi.mocked(getLearningAssetReview).mockResolvedValue({
			...LEARNING_ASSET_REVIEW,
			due: IN_ONE_MINUTE(),
		});
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					learningAssetQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual([
			"2",
			"3",
			"1",
		]);
		expect(navigate).toHaveBeenCalledWith("/card/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should drop the current element and move forward when it was finished", async () => {
		// Arrange

		vi.mocked(getLearningAssetReview).mockResolvedValue({
			...LEARNING_ASSET_REVIEW,
			due: inMs(-60_000),
			finishedAt: "2024-01-01T00:00:00Z",
		});
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [learningAssetQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(learningAssetElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		expect(
			store.getState().study.queue.map(item => item.elementId.id),
		).toEqual(["2"]);
		expect(navigate).toHaveBeenCalledWith("/card/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should finish the session when the rescheduled element was the last one in the queue", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(IN_TWO_DAYS()),
		);
		const finished = vi.fn();
		window.addEventListener(STUDY_SESSION_FINISHED, finished);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));
		window.removeEventListener(STUDY_SESSION_FINISHED, finished);

		// Assert

		expect(finished).toHaveBeenCalledTimes(1);
		expect(store.getState().study.status).toBe("editing");
	});

	it("Should leave the session untouched when the current element is still due", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(inMs(-60_000)),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		expect(
			store.getState().study.queue.map(item => item.elementId.id),
		).toEqual(["1", "2"]);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should do nothing when no study session is running", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				status: "editing",
				queue: [cardQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		expect(getCardReview).not.toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should wrap around to the front of the queue when the last element in the queue is rescheduled within the session", async () => {
		// Arrange

		vi.mocked(getLearningAssetReview).mockResolvedValue({
			...LEARNING_ASSET_REVIEW,
			elementId: { type: "learningAsset", id: "3" },
			due: IN_ONE_MINUTE(),
		});
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					learningAssetQueueItem("3"),
				],
			},
			elements: elementsStateFor(learningAssetElement("3")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual([
			"1",
			"2",
			"3",
		]);
		expect(navigate).toHaveBeenCalledWith("/card/1", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should show a notification and leave the session untouched when reading the schedule fails", async () => {
		// Arrange

		const show = vi
			.spyOn(notifications, "show")
			.mockImplementation(() => "");
		// The thunk logs the failure it reports; keep it out of the test output.
		const logError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		vi.mocked(getCardReview).mockRejectedValue(
			new Error("Database is busy"),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		expect(show).toHaveBeenCalledWith(
			expect.objectContaining({ color: "red" }),
		);
		expect(logError).toHaveBeenCalled();
		expect(
			store.getState().study.queue.map(item => item.elementId.id),
		).toEqual(["1", "2"]);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should do nothing when the viewed element is not part of the session queue", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: { ...BASE_STUDY_STATE, queue: [cardQueueItem("1")] },
			elements: elementsStateFor(cardElement("2")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		expect(getCardReview).not.toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});
});

describe("applyScheduleChangeAction while away", () => {
	it("Should not move the session on when the user is away from a rescheduled element", async () => {
		// Arrange

		vi.mocked(getCardReview).mockResolvedValue(
			makeCardReview(IN_TWO_DAYS()),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				away: true,
				timedElementId: { type: "card", id: "1" },
			},
			// Still loaded from before the user left for a page without an element.
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(applyScheduleChangeAction(navigate));

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1", "2"]);
		expect(navigate).not.toHaveBeenCalled();
	});
});

describe("dropSessionElementsAction", () => {
	it("Should drop the current element and move on when it was suspended", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				totalCount: 2,
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction([{ type: "card", id: "1" }], navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["2"]);
		expect(state.totalCount).toBe(2);
		expect(navigate).toHaveBeenCalledWith("/card/2", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should move on when the element under review is suspended before it has loaded", async () => {
		// Arrange

		vi.mocked(elementExists).mockResolvedValue(true);
		vi.mocked(getElementById).mockImplementation(id =>
			Promise.resolve(elementFor(id)),
		);
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("2"), cardQueueItem("3")],
				totalCount: 3,
				timedElementId: { type: "card", id: "2" },
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction([{ type: "card", id: "2" }], navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["3"]);
		expect(state.timedElementId).toEqual({ type: "card", id: "3" });
		expect(navigate).toHaveBeenCalledWith("/card/3", {
			state: REVIEW_NAVIGATION_STATE,
		});
	});

	it("Should stay on the element the user opened when the next one was still loading", async () => {
		// Arrange

		const opened = { type: "extract" as const, id: "opened" };
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				totalCount: 2,
			},
			elements: elementsStateFor(cardElement("1")),
		});
		vi.mocked(elementExists).mockResolvedValue(true);
		vi.mocked(getElementById).mockImplementation(id => {
			store.dispatch(elementRequested(opened));
			store.dispatch(sessionRouteChangedAction(opened, false));
			return Promise.resolve(elementFor(id));
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction([{ type: "card", id: "1" }], navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(navigate).not.toHaveBeenCalled();
		expect(state.timedElementId).toEqual({ type: "card", id: "2" });
		expect(state.away).toBe(true);
	});

	it("Should stay on the element chosen from the queue when the next one was still loading", async () => {
		// Arrange

		const opened = cardQueueItem("3").elementId;
		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
				totalCount: 3,
			},
			elements: elementsStateFor(cardElement("1")),
		});
		vi.mocked(elementExists).mockResolvedValue(true);
		vi.mocked(getElementById).mockImplementation(id => {
			store.dispatch(elementRequested(opened));
			store.dispatch(sessionRouteChangedAction(opened, true));
			return Promise.resolve(elementFor(id));
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction([{ type: "card", id: "1" }], navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(navigate).not.toHaveBeenCalled();
		expect(state.queue).toEqual([cardQueueItem("2"), cardQueueItem("3")]);
		expect(state.timedElementId).toEqual(opened);
		expect(state.away).toBe(false);
	});

	it("Should remove queued elements without moving on when other elements were suspended", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [
					cardQueueItem("1"),
					cardQueueItem("2"),
					cardQueueItem("3"),
				],
				totalCount: 3,
			},
			elements: elementsStateFor(cardElement("1")),
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction(
				[
					{ type: "card", id: "3" },
					{ type: "card", id: "9" },
				],
				navigate,
			),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1", "2"]);
		expect(state.totalCount).toBe(2);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should remove suspended elements from the queue when the viewed element is outside the session", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1"), cardQueueItem("2")],
				totalCount: 2,
			},
			elements: elementsStateFor(cardElement("9")),
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction([{ type: "card", id: "2" }], navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.queue.map(item => item.elementId.id)).toEqual(["1"]);
		expect(state.totalCount).toBe(1);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("Should end the session when it loses its whole queue while the user is away", async () => {
		// Arrange

		const navigate = vi.fn() as unknown as NavigateFunction;
		const listener = vi.fn();
		window.addEventListener(STUDY_SESSION_FINISHED, listener);
		const store = setupStore({
			study: {
				...BASE_STUDY_STATE,
				queue: [cardQueueItem("1")],
				totalCount: 1,
				away: true,
				timedElementId: { type: "card", id: "1" },
			},
			elements: elementsStateFor(cardElement("9")),
		});

		// Act

		await store.dispatch(
			dropSessionElementsAction([{ type: "card", id: "1" }], navigate),
		);

		// Assert

		const state = store.getState().study;
		expect(state.status).toBe("editing");
		expect(state.away).toBe(false);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(navigate).not.toHaveBeenCalled();
		window.removeEventListener(STUDY_SESSION_FINISHED, listener);
	});
});
