import { useState } from "react";
import useAppSelector from "../../../hooks/useAppSelector";
import { useElementParams } from "../../../hooks/useElementParams";
import {
	selectStudyCardPhase,
	selectStudySessionElement,
} from "../../../stores/study/studySelectors";
import { ElementId } from "../../../types/elements/elementId";
import { isSameElement } from "../../../utils/elementKey";

/**
 * Whether the open card is under review, and its answer still hidden. A card being left keeps its state
 * until the next element has loaded, as the session moves on before that.
 */
export function useCardReviewState(elementId: ElementId) {
	const sessionElement = useAppSelector(selectStudySessionElement);
	const cardPhase = useAppSelector(selectStudyCardPhase);
	const routeElement = useElementParams();
	// Only the card being reviewed hides its answer, not one opened mid-session.
	const inReview =
		sessionElement !== null && isSameElement(sessionElement, elementId);
	const answerHidden = inReview && cardPhase === "question";

	const [kept, setKept] = useState({ inReview, answerHidden });
	const isLeaving =
		!inReview &&
		routeElement !== null &&
		!isSameElement(routeElement, elementId);
	if (isLeaving) return kept;

	if (kept.inReview !== inReview || kept.answerHidden !== answerHidden)
		setKept({ inReview, answerHidden });
	return { inReview, answerHidden };
}
