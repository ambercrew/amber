import {
	DefaultScheduler,
	Rating as FsrsRating,
	State as FsrsState,
	type DefaultSchedulerCard,
	type DefaultSchedulerCardInput,
	type Grade,
	type ScheduleStatus,
	type StepUnit,
} from "ts-fsrs";
import { CardReviewDto } from "../../../api/study/dto/cardReviewDto";
import { FsrsVersion } from "../../../api/study/dto/fsrsVersion";
import { StudyProfileDto } from "../../../api/study/dto/studyProfileDto";
import { CardState } from "../../../types/study/cardState";
import { Rating } from "../../../types/study/rating";
import { startOfLocalDay } from "../../../utils/startOfLocalDay";
import { fsrsVersionOf } from "./fsrsVersion";

// Scheduled here, not in the backend, because ts-fsrs implements the whole scheduler (states, steps,
// rounding, the maximum interval), while the `fsrs` crate only offers the memory model.

// FSRS-7's card, a superset of FSRS-6's, so one shape serves both versions.
type FsrsCard = DefaultSchedulerCard<"FSRS-7">;
type FsrsCardInput = DefaultSchedulerCardInput<"FSRS-7">;
type FsrsStateValue = (typeof FsrsState)[keyof typeof FsrsState];

export interface CardScheduler {
	version: FsrsVersion;
	newCard: (cardId: string, now: Date) => FsrsCard;
	review: (card: FsrsCardInput, now: Date, grade: Grade) => FsrsCard;
}

const GRADES: Record<Rating, Grade> = {
	again: FsrsRating.Again,
	hard: FsrsRating.Hard,
	good: FsrsRating.Good,
	easy: FsrsRating.Easy,
};

const FSRS_STATES: Record<CardState, FsrsStateValue> = {
	new: FsrsState.New,
	learning: FsrsState.Learning,
	review: FsrsState.Review,
	relearning: FsrsState.Relearning,
};

const CARD_STATES: Record<FsrsStateValue, CardState> = {
	[FsrsState.New]: "new",
	[FsrsState.Learning]: "learning",
	[FsrsState.Review]: "review",
	[FsrsState.Relearning]: "relearning",
};

// ts-fsrs counts relearning as learning in its schedule status.
const SCHEDULE_STATUSES: Record<CardState, ScheduleStatus> = {
	new: "new",
	learning: "learning",
	review: "review",
	relearning: "learning",
};

export async function createScheduler(
	profile: StudyProfileDto,
): Promise<CardScheduler> {
	const options = {
		weights: profile.fsrsParams.length > 0 ? profile.fsrsParams : undefined,
		desiredRetention: profile.desiredRetention,
		// An empty list means no steps, not ts-fsrs's defaults.
		learningSteps: profile.learningSteps as StepUnit[],
		relearningSteps: profile.relearningSteps as StepUnit[],
		maximumInterval: profile.maximumIntervalDays,
	};
	if (fsrsVersionOf(profile.fsrsParams) === "fsrs7") {
		const scheduler = await DefaultScheduler({
			...options,
			version: "FSRS-7",
		});
		return {
			version: "fsrs7",
			newCard: (cardId, now) => scheduler.newCard({ cardId, now }),
			review: (card, now, grade) =>
				scheduler.review({ card, now, grade }).card,
		};
	}
	const scheduler = await DefaultScheduler({ ...options, version: "FSRS-6" });
	// FSRS-6 has one trace, stored as the fast one too, as the `fsrs` crate does. A switch of version
	// doesn't carry states over: the backend rebuilds them from the review logs.
	const withFastTrace = <T extends { stability: number }>(card: T) => ({
		...card,
		stabilityFast: card.stability,
	});
	return {
		version: "fsrs6",
		newCard: (cardId, now) =>
			withFastTrace(scheduler.newCard({ cardId, now })),
		review: (card, now, grade) =>
			withFastTrace(scheduler.review({ card, now, grade }).card),
	};
}

function toFsrsCard(review: CardReviewDto): FsrsCardInput {
	return {
		cardId: review.cardId,
		dueAt: new Date(review.due),
		stability: review.stability,
		// FSRS-7 needs both traces; a state saved without the fast one starts it at the slow one.
		stabilityFast:
			review.stabilityFast > 0 ? review.stabilityFast : review.stability,
		difficulty: review.difficulty,
		scheduledDays: review.scheduledDays,
		learningStep: review.learningSteps,
		reps: review.reps,
		lapses: review.lapses,
		state: FSRS_STATES[review.state],
		scheduleStatus: SCHEDULE_STATUSES[review.state],
		lastReviewAt: review.lastReviewed
			? new Date(review.lastReviewed)
			: null,
	};
}

// A card scheduled days ahead is due from the start of its day, as in Anki, so both apps show it all day.
function dueDate(card: FsrsCard): Date {
	return card.scheduledDays >= 1 ? startOfLocalDay(card.dueAt) : card.dueAt;
}

function toCardReview(cardId: string, card: FsrsCard): CardReviewDto {
	return {
		cardId,
		due: dueDate(card).toISOString(),
		stability: card.stability,
		stabilityFast: card.stabilityFast,
		difficulty: card.difficulty,
		reps: card.reps,
		lapses: card.lapses,
		state: CARD_STATES[card.state],
		lastReviewed: card.lastReviewAt
			? card.lastReviewAt.toISOString()
			: null,
		// FSRS-7 schedules in fractional days; the backend and Anki keep whole ones, and under a day
		// becomes 0, due at its time of day like a learning step (see `dueDate`).
		scheduledDays: Math.floor(card.scheduledDays),
		learningSteps: card.learningStep,
	};
}

/**
 * The review each rating would give `review` graded at `now`, so the buttons' previewed due dates and
 * the saved review come from one computation.
 */
export function scheduleAllRatings(
	scheduler: CardScheduler,
	review: CardReviewDto,
	now: Date,
): Record<Rating, CardReviewDto> {
	const card = toFsrsCard(review);
	const scheduled = (rating: Rating) =>
		toCardReview(
			review.cardId,
			scheduler.review(card, now, GRADES[rating]),
		);

	return {
		again: scheduled("again"),
		hard: scheduled("hard"),
		good: scheduled("good"),
		easy: scheduled("easy"),
	};
}

/**
 * A card's review state after replaying `reviews` (oldest first) from `start`,
 * or from a new card without one, e.g. once reviews made in Anki arrive.
 */
export function replayReviews(
	scheduler: CardScheduler,
	cardId: string,
	reviews: { reviewedAt: string; rating: Rating }[],
	start: CardReviewDto | null = null,
): CardReviewDto {
	let card: FsrsCardInput = start
		? toFsrsCard(start)
		: scheduler.newCard(
				cardId,
				new Date(reviews[0]?.reviewedAt ?? Date.now()),
			);
	for (const review of reviews) {
		card = scheduler.review(
			card,
			new Date(review.reviewedAt),
			GRADES[review.rating],
		);
	}
	return toCardReview(cardId, card as FsrsCard);
}
