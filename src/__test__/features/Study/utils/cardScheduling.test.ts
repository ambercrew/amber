import { CardReviewDto } from "../../../../api/study/dto/cardReviewDto";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";
import {
	createScheduler,
	replayReviews,
	scheduleAllRatings,
} from "../../../../features/Study/utils/cardScheduling";
import { FSRS_DEFAULT_PARAMS } from "../../../../features/Study/utils/fsrsVersion";
import { startOfLocalDay } from "../../../../utils/startOfLocalDay";

const NOW = new Date("2024-06-01T12:00:00Z");

const PROFILE: StudyProfileDto = {
	id: "profile-1",
	createdAt: "2024-01-01T00:00:00Z",
	modifiedAt: "2024-01-01T00:00:00Z",
	name: "Default",
	isDefault: true,
	desiredRetention: 0.9,
	// Empty means "use the FSRS defaults".
	fsrsParams: [],
	learningSteps: ["1m", "10m"],
	relearningSteps: ["10m"],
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
};

const CUSTOM_STEPS_PROFILE: StudyProfileDto = {
	...PROFILE,
	id: "profile-2",
	learningSteps: ["5m", "15m"],
	relearningSteps: ["30m"],
};

const NO_STEPS_PROFILE: StudyProfileDto = {
	...PROFILE,
	id: "profile-3",
	learningSteps: [],
	relearningSteps: [],
};

const NEW_CARD: CardReviewDto = {
	cardId: "card-1",
	due: NOW.toISOString(),
	stability: 0,
	stabilityFast: 0,
	difficulty: 0,
	reps: 0,
	lapses: 0,
	state: "new",
	lastReviewed: null,
	scheduledDays: 0,
	learningSteps: 0,
};

const REVIEW_CARD: CardReviewDto = {
	cardId: "card-1",
	due: NOW.toISOString(),
	stability: 100,
	stabilityFast: 100,
	difficulty: 5,
	reps: 8,
	lapses: 0,
	state: "review",
	lastReviewed: new Date("2024-03-01T12:00:00Z").toISOString(),
	scheduledDays: 92,
	learningSteps: 0,
};

function minutesUntilDue(due: string): number {
	return (new Date(due).getTime() - NOW.getTime()) / 60_000;
}

describe("scheduleAllRatings", () => {
	it("Should cap the interval at the profile's maximum when a mature card is rated Easy", async () => {
		// Arrange

		const profile = { ...PROFILE, maximumIntervalDays: 30 };

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(profile),
			REVIEW_CARD,
			NOW,
		).easy;

		// Assert

		expect(actual.scheduledDays).toBe(30);
	});

	it("Should keep a new card in learning on its second step when rated Good", async () => {
		// Arrange

		const review = NEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(PROFILE),
			review,
			NOW,
		).good;

		// Assert

		expect(actual.state).toBe("learning");
		expect(actual.learningSteps).toBe(1);
		expect(minutesUntilDue(actual.due)).toBe(10);
	});

	it("Should keep a new card on its first step when rated Again", async () => {
		// Arrange

		const review = NEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(PROFILE),
			review,
			NOW,
		).again;

		// Assert

		expect(actual.state).toBe("learning");
		expect(minutesUntilDue(actual.due)).toBe(1);
	});

	it("Should send a lapsed review card to a relearning step rather than days out when rated Again", async () => {
		// Arrange

		const review = REVIEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(PROFILE),
			review,
			NOW,
		).again;

		// Assert

		expect(actual.state).toBe("relearning");
		expect(actual.lapses).toBe(1);
		expect(minutesUntilDue(actual.due)).toBe(10);
	});

	it("Should return a relearning card to review when rated Good on its last relearning step", async () => {
		// Arrange

		const scheduler = await createScheduler(PROFILE);
		const review = scheduleAllRatings(scheduler, REVIEW_CARD, NOW).again;

		// Act

		const actual = scheduleAllRatings(
			scheduler,
			review,
			new Date(review.due),
		).good;

		// Assert

		expect(actual.state).toBe("review");
		expect(actual.lapses).toBe(1);
		expect(actual.scheduledDays).toBeGreaterThanOrEqual(1);
	});

	it("Should make a review card due from the start of its day when rated Good", async () => {
		// Arrange

		const review = REVIEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(PROFILE),
			review,
			NOW,
		).good;

		// Assert

		const dueDay = new Date(NOW);
		dueDay.setDate(dueDay.getDate() + actual.scheduledDays);
		expect(actual.state).toBe("review");
		expect(actual.scheduledDays).toBeGreaterThan(1);
		expect(actual.due).toBe(startOfLocalDay(dueDay).toISOString());
	});

	it("Should order the four ratings from the shortest to the longest interval when a review card is graded", async () => {
		// Arrange

		const review = REVIEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(PROFILE),
			review,
			NOW,
		);

		// Assert

		const dueTimes = [
			actual.again,
			actual.hard,
			actual.good,
			actual.easy,
		].map(scheduled => new Date(scheduled.due).getTime());
		expect(dueTimes).toEqual([...dueTimes].sort((a, b) => a - b));
	});

	it("Should carry the card id onto every scheduled review", async () => {
		// Arrange

		const review = NEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(PROFILE),
			review,
			NOW,
		);

		// Assert

		expect(
			Object.values(actual).map(scheduled => scheduled.cardId),
		).toEqual(["card-1", "card-1", "card-1", "card-1"]);
	});

	it("Should use the profile's learning steps instead of the ts-fsrs defaults when rated Again", async () => {
		// Arrange

		const review = NEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(CUSTOM_STEPS_PROFILE),
			review,
			NOW,
		).again;

		// Assert

		expect(actual.state).toBe("learning");
		expect(minutesUntilDue(actual.due)).toBe(5);
	});

	it("Should use the profile's relearning steps instead of the ts-fsrs defaults when a review card is rated Again", async () => {
		// Arrange

		const review = REVIEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(CUSTOM_STEPS_PROFILE),
			review,
			NOW,
		).again;

		// Assert

		expect(actual.state).toBe("relearning");
		expect(minutesUntilDue(actual.due)).toBe(30);
	});

	it("Should send a new card straight to review when rated Good with no learning steps", async () => {
		// Arrange

		const review = NEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(NO_STEPS_PROFILE),
			review,
			NOW,
		).good;

		// Assert

		expect(actual.state).toBe("review");
		expect(actual.scheduledDays).toBeGreaterThanOrEqual(1);
	});

	it("Should keep a lapsed review card in review days out when rated Again with no relearning steps", async () => {
		// Arrange

		const review = REVIEW_CARD;

		// Act

		const actual = scheduleAllRatings(
			await createScheduler(NO_STEPS_PROFILE),
			review,
			NOW,
		).again;

		// Assert

		const dueDay = new Date(NOW);
		dueDay.setDate(dueDay.getDate() + actual.scheduledDays);
		expect(actual.state).toBe("review");
		expect(actual.lapses).toBe(1);
		expect(actual.due).toBe(startOfLocalDay(dueDay).toISOString());
	});

	it("Should match grading each review in turn when replaying a review history", async () => {
		// Arrange

		const first = new Date("2024-06-01T12:00:00Z");
		const second = new Date("2024-06-01T12:10:00Z");
		const afterFirst = scheduleAllRatings(
			await createScheduler(NO_STEPS_PROFILE),
			{ ...NEW_CARD, due: first.toISOString() },
			first,
		).good;
		const expected = scheduleAllRatings(
			await createScheduler(NO_STEPS_PROFILE),
			afterFirst,
			second,
		).hard;

		// Act

		const actual = replayReviews(
			await createScheduler(NO_STEPS_PROFILE),
			"card-1",
			[
				{ reviewedAt: first.toISOString(), rating: "good" },
				{ reviewedAt: second.toISOString(), rating: "hard" },
			],
		);

		// Assert

		expect(actual).toEqual(expected);
	});

	it("Should continue from the given schedule when replaying with a start", async () => {
		// Arrange

		const graded = new Date("2024-06-01T12:00:00Z");
		const reviewedAt = new Date("2024-06-05T12:00:00Z");
		const start = scheduleAllRatings(
			await createScheduler(NO_STEPS_PROFILE),
			{ ...NEW_CARD, due: graded.toISOString() },
			graded,
		).good;
		const expected = scheduleAllRatings(
			await createScheduler(NO_STEPS_PROFILE),
			start,
			reviewedAt,
		).good;

		// Act

		const actual = replayReviews(
			await createScheduler(NO_STEPS_PROFILE),
			NEW_CARD.cardId,
			[{ reviewedAt: reviewedAt.toISOString(), rating: "good" }],
			start,
		);

		// Assert

		expect(actual).toEqual(expected);
	});
});

describe("FSRS versions", () => {
	const FSRS7_PROFILE: StudyProfileDto = {
		...PROFILE,
		id: "profile-7",
		fsrsParams: [...FSRS_DEFAULT_PARAMS.fsrs7],
	};

	it("Should schedule with FSRS-7 when the profile has FSRS-7's weights", async () => {
		// Arrange

		const profile = FSRS7_PROFILE;

		// Act

		const actual = await createScheduler(profile);

		// Assert

		expect(actual.version).toBe("fsrs7");
	});

	it("Should schedule with FSRS-6 when the profile has FSRS-6's weights", async () => {
		// Arrange

		const profile = {
			...PROFILE,
			fsrsParams: [...FSRS_DEFAULT_PARAMS.fsrs6],
		};

		// Act

		const actual = await createScheduler(profile);

		// Assert

		expect(actual.version).toBe("fsrs6");
	});

	it("Should store whole scheduled days when FSRS-7 schedules a fractional interval", async () => {
		// Arrange

		const scheduler = await createScheduler(FSRS7_PROFILE);

		// Act

		const actual = scheduleAllRatings(scheduler, REVIEW_CARD, NOW);

		// Assert

		for (const review of Object.values(actual)) {
			expect(Number.isInteger(review.scheduledDays)).toBe(true);
		}
		expect(actual.good.stabilityFast).toBeGreaterThan(0);
	});

	it("Should start the fast trace at the stability when FSRS-7 grades a card without one", async () => {
		// Arrange

		const scheduler = await createScheduler(FSRS7_PROFILE);
		const review = { ...REVIEW_CARD, stabilityFast: 0 };

		// Act

		const actual = scheduleAllRatings(scheduler, review, NOW).good;

		// Assert

		expect(actual).toEqual(
			scheduleAllRatings(
				scheduler,
				{ ...REVIEW_CARD, stabilityFast: REVIEW_CARD.stability },
				NOW,
			).good,
		);
	});

	it("Should keep the fast trace equal to the stability when FSRS-6 grades a card", async () => {
		// Arrange

		const scheduler = await createScheduler(PROFILE);
		const review = { ...REVIEW_CARD, stabilityFast: 3 };

		// Act

		const actual = scheduleAllRatings(scheduler, review, NOW).good;

		// Assert

		expect(actual.stabilityFast).toBe(actual.stability);
	});
});
