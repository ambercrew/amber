import { useCallback, useEffect, useMemo, useState } from "react";
import { getCardScheduling } from "../../../api/study/api/studyApi";
import { CardSchedulingDto } from "../../../api/study/dto/cardSchedulingDto";
import { CardReviewDto } from "../../../api/study/dto/cardReviewDto";
import { CARD_MEMORY_STATES_CHANGED_EVENT } from "../../../api/study/events/cardMemoryStatesChangedEvent";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { CardPhase } from "../../../stores/study/studyReducer";
import { Rating } from "../../../types/study/rating";
import {
	CardScheduler,
	createScheduler,
	scheduleAllRatings,
} from "../utils/cardScheduling";

interface LoadedScheduling {
	review: CardReviewDto;
	scheduler: CardScheduler;
}

export interface CardScheduling {
	preview: Record<Rating, CardReviewDto> | null;
	schedule: (rating: Rating) => CardReviewDto | null;
}

/**
 * Loads a card's review state and profile and schedules it with ts-fsrs, again on each showing of it
 * (a new card, or back to its question), as a card requeued in the session keeps its id but not its
 * review state, and when new weights rebuilt memory states. Grading doesn't reload it, so the
 * buttons' durations hold until the next card. Returning from away is a new showing too, as the
 * session element is `null` meanwhile.
 */
export function useCardScheduling(
	cardId: string | null,
	cardPhase: CardPhase,
): CardScheduling {
	const [loaded, setLoaded] = useState<LoadedScheduling | null>(null);
	const [tracked, setTracked] = useState({ cardId, cardPhase, showing: 0 });
	const newShowing =
		cardId !== tracked.cardId ||
		(cardPhase === "question" && tracked.cardPhase !== "question");

	// Drop the previous showing's inputs during the render that switches,
	// so no preview is ever shown for the wrong card or state while the next load runs.
	if (newShowing || cardPhase !== tracked.cardPhase) {
		setTracked({
			cardId,
			cardPhase,
			showing: tracked.showing + (newShowing ? 1 : 0),
		});
		if (newShowing) setLoaded(null);
	}
	const { showing } = tracked;

	useTauriEvent(CARD_MEMORY_STATES_CHANGED_EVENT, () => {
		setTracked(current => ({ ...current, showing: current.showing + 1 }));
		setLoaded(null);
	});

	useEffect(() => {
		if (!cardId) return;

		let cancelled = false;
		void getCardScheduling(cardId)
			.then(async ({ profile, review }: CardSchedulingDto) => ({
				review,
				scheduler: await createScheduler(profile),
			}))
			.then(next => {
				if (!cancelled) setLoaded(next);
			});

		return () => {
			cancelled = true;
		};
	}, [cardId, showing]);

	const preview = useMemo(
		() =>
			loaded
				? scheduleAllRatings(
						loaded.scheduler,
						loaded.review,
						new Date(),
					)
				: null,
		[loaded],
	);

	const schedule = useCallback(
		(rating: Rating) =>
			loaded
				? scheduleAllRatings(
						loaded.scheduler,
						loaded.review,
						new Date(),
					)[rating]
				: null,
		[loaded],
	);

	return { preview, schedule };
}
