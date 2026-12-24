import { ElementId } from "../../../types/elements/elementId";

export interface PreviewDueSpreadRequestDto {
	elementIds: ElementId[];
	days: number;
}

export interface SpreadDueDatesRequestDto {
	elementIds: ElementId[];
	/** A local date, as `YYYY-MM-DD`. */
	firstDay: string;
	days: number;
}

export interface DueSpreadPlanResponseDto {
	count: number;
	/** Folders, suspended and finished elements, which are never due. */
	skipped: number;
	leastPerDay: number;
	mostPerDay: number;
}

/** What a spread did to one element, for `undoDueSpread`. */
export interface SpreadDueDto {
	elementId: ElementId;
	previous: string;
	spread: string;
}
