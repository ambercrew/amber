import { ElementId } from "../../../types/elements/elementId";
import { PriorityInfoDto } from "./priorityInfoDto";

/** A place in the priority queue as the user picks it. */
export type PriorityTargetDto =
	| { type: "position"; position: number }
	| { type: "percentile"; percentile: number };

export interface ResolvePriorityRequestDto {
	/** `null` for an element not created yet. */
	elementId: ElementId | null;
	target: PriorityTargetDto;
}

export interface ResolvedPriorityResponseDto extends PriorityInfoDto {
	/** The percentile gap between two adjacent positions. */
	percentileStep: number;
}
