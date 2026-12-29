import { act, fireEvent, screen } from "@testing-library/react";
import { Link, Route, Routes } from "react-router";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { useCardReviewState } from "../../../../features/ElementViewer/hooks/useCardReviewState";
import { useStudySessionAway } from "../../../../features/Study/hooks/useStudySessionAway";
import { paths } from "../../../../paths";
import {
	answerShown,
	sessionStopped,
	StudyState,
} from "../../../../stores/study/studyReducer";
import { REVIEW_NAVIGATION_STATE } from "../../../../types/study/reviewNavigationState";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

const REVIEWED = { type: "card" as const, id: "1" };
const NEXT = { type: "card" as const, id: "2" };

const STUDYING_STATE: StudyState = {
	status: "studying",
	queue: [
		{ elementId: REVIEWED, title: "Card 1" },
		{ elementId: NEXT, title: "Card 2" },
	],
	totalCount: 2,
	cardPhase: "question",
	shownAt: null,
	counts: { cards: 0, learningAssets: 0, extracts: 0, finished: 0 },
	summary: null,
	studyScope: null,
	daysAhead: null,
	away: false,
	timedElementId: REVIEWED,
	timeSpent: {},
	startedAt: null,
	resume: null,
};

/** The reviewed card's view, which stays the loaded one, with every state it was rendered with. */
function renderReviewedCard() {
	const states: ReturnType<typeof useCardReviewState>[] = [];
	function CardView() {
		useStudySessionAway();
		states.push(useCardReviewState(REVIEWED));
		const next = paths.element(NEXT.type, NEXT.id);
		return (
			<>
				<Link to={next} state={REVIEW_NAVIGATION_STATE}>
					Review next
				</Link>
				<Link to={next}>Visit next</Link>
			</>
		);
	}
	const { store } = renderWithProviders(
		<Routes>
			<Route path=":type/:id" element={<CardView />} />
		</Routes>,
		{
			preloadedState: {
				study: STUDYING_STATE,
				elements: {
					tree: [],
					isLoading: false,
					error: null,
					currentElement: {
						type: "card",
						data: { meta: { elementId: REVIEWED } },
					} as AnyElementDto,
					zoomOwnedByCurrentView: false,
				},
			},
			memoryRouterProps: {
				initialEntries: [paths.element(REVIEWED.type, REVIEWED.id)],
			},
		},
	);
	return { store, states };
}

describe("useCardReviewState", () => {
	it.each(["Review next", "Visit next"])(
		"Should stay in review with its answer hidden when left through '%s' before the next element has loaded",
		link => {
			// Arrange

			const { store, states } = renderReviewedCard();

			// Act

			fireEvent.click(screen.getByText(link));

			// Assert

			const { away, timedElementId } = store.getState().study;
			expect(away || timedElementId?.id === NEXT.id).toBe(true);
			expect(new Set(states.map(state => JSON.stringify(state)))).toEqual(
				new Set([
					JSON.stringify({ inReview: true, answerHidden: true }),
				]),
			);
		},
	);

	it("Should keep its answer shown when left after showing it", () => {
		// Arrange

		const { store, states } = renderReviewedCard();
		act(() => void store.dispatch(answerShown()));

		// Act

		fireEvent.click(screen.getByText("Review next"));

		// Assert

		expect(states[states.length - 1]).toEqual({
			inReview: true,
			answerHidden: false,
		});
	});

	it("Should leave the review when the session ends on the open card", () => {
		// Arrange

		const { store, states } = renderReviewedCard();

		// Act

		act(() => void store.dispatch(sessionStopped()));

		// Assert

		expect(states[states.length - 1]).toEqual({
			inReview: false,
			answerHidden: false,
		});
	});
});
