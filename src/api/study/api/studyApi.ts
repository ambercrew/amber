import { ElementStatus } from "../../../types/study/elementStatus";
import { invoke } from "@tauri-apps/api/core";
import { ElementId } from "../../../types/elements/elementId";
import { Rating } from "../../../types/study/rating";
import { CardReviewDto } from "../dto/cardReviewDto";
import { CardSchedulingDto } from "../dto/cardSchedulingDto";
import {
	DueSpreadPlanResponseDto,
	PreviewDueSpreadRequestDto,
	SpreadDueDatesRequestDto,
	SpreadDueDto,
} from "../dto/dueSpreadDto";
import { DueElementDto } from "../dto/dueElementDto";
import { DueElementsRequestDto } from "../dto/dueElementsRequestDto";
import { LearningAssetReviewDto } from "../dto/learningAssetReviewDto";
import { RegisteredCardReviewDto } from "../dto/registeredCardReviewDto";

export function getDueElements(
	request: DueElementsRequestDto,
): Promise<DueElementDto[]> {
	return invoke("get_due_elements", { request });
}

/** How many elements {@link getDueElements} would return. */
export function countDueElements(
	request: DueElementsRequestDto,
): Promise<number> {
	return invoke("count_due_elements", { request });
}

/** Records a deferral on every device, so today's queue puts the element last. */
export function deferLearningAsset(elementId: ElementId): Promise<void> {
	return invoke("defer_learning_asset", { elementId });
}

export function registerCardReview(
	review: CardReviewDto,
	rating: Rating,
	durationMs: number | null,
): Promise<RegisteredCardReviewDto> {
	return invoke("register_card_review", { review, rating, durationMs });
}

export function getCardScheduling(cardId: string): Promise<CardSchedulingDto> {
	return invoke("get_card_scheduling", { cardId });
}

export function nextLearningAsset(
	elementId: ElementId,
	durationMs: number | null,
): Promise<LearningAssetReviewDto> {
	return invoke("next_learning_asset", { elementId, durationMs });
}

export function previewNextLearningAsset(
	elementId: ElementId,
): Promise<string> {
	return invoke("preview_next_learning_asset", { elementId });
}

export function finishLearningAsset(
	elementId: ElementId,
	durationMs: number | null,
): Promise<LearningAssetReviewDto> {
	return invoke("finish_learning_asset", { elementId, durationMs });
}

export function unfinishLearningAsset(
	elementId: ElementId,
): Promise<LearningAssetReviewDto> {
	return invoke("unfinish_learning_asset", { elementId });
}

export function getCardReview(cardId: string): Promise<CardReviewDto | null> {
	return invoke("get_card_review", { cardId });
}

export function getLearningAssetReview(
	elementId: ElementId,
): Promise<LearningAssetReviewDto | null> {
	return invoke("get_learning_asset_review", { elementId });
}

export function setElementsStatus(
	elementIds: ElementId[],
	status: ElementStatus,
): Promise<number> {
	return invoke("set_elements_status", { elementIds, status });
}

export function resetRepetitionsBulk(elementIds: ElementId[]): Promise<void> {
	return invoke("reset_repetitions_bulk", { elementIds });
}

export function setElementDue(
	elementId: ElementId,
	due: string,
): Promise<void> {
	return invoke("set_element_due", { elementId, due });
}

export function setElementDueBulk(
	elementIds: ElementId[],
	due: string,
): Promise<void> {
	return invoke("set_element_due_bulk", { elementIds, due });
}

export function previewDueSpread(
	dto: PreviewDueSpreadRequestDto,
): Promise<DueSpreadPlanResponseDto> {
	return invoke("preview_due_spread", { dto });
}

/** Returns what it changed, for `undoDueSpread`. */
export function spreadDueDates(
	dto: SpreadDueDatesRequestDto,
): Promise<SpreadDueDto[]> {
	return invoke("spread_due_dates", { dto });
}

/** Leaves alone the elements finished, graded or made due another day since the spread. */
export function undoDueSpread(spreadDues: SpreadDueDto[]): Promise<void> {
	return invoke("undo_due_spread", { dto: { spreadDues } });
}

export function getFuzzFactor(): Promise<number> {
	return invoke("get_fuzz_factor");
}

export function setFuzzFactor(fuzzFactor: number): Promise<void> {
	return invoke("set_fuzz_factor", { fuzzFactor });
}

/** One learning asset or extract follows this many cards; `null` when only priority decides. */
export function getCardsPerReading(): Promise<number | null> {
	return invoke("get_cards_per_reading");
}

export function setCardsPerReading(
	cardsPerReading: number | null,
): Promise<void> {
	return invoke("set_cards_per_reading", { cardsPerReading });
}
