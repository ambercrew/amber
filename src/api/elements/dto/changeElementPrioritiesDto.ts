import { ElementId } from "../../../types/elements/elementId";

export interface PercentileRangeDto {
	from: number;
	to: number;
}

/** How a bulk priority change moves the elements; the backend works out where to. */
export type PriorityChangeDto =
	| ({
			type: "range";
			/** `"given"` is the order of the element ids. */
			order: "currentPriority" | "given";
	  } & PercentileRangeDto)
	| { type: "raise" | "lower"; percent: number };

export interface ChangeElementPrioritiesRequestDto {
	elementIds: ElementId[];
	change: PriorityChangeDto;
}

export interface PreviewElementPrioritiesRequestDto extends ChangeElementPrioritiesRequestDto {
	/** How many elements to list from each end of the plan, as it can hold every element. */
	listedAtEachEnd: number;
}

/** An element's percentiles now and after the change. */
export interface PlannedPriorityDto {
	elementId: ElementId;
	before: number;
	after: number;
}

export type PriorityPlanResponseDto =
	| {
			type: "fits";
			/** The elements at the front of the plan, or all of them when there are few. */
			first: PlannedPriorityDto[];
			/** How many between `first` and `last` aren't listed. */
			hidden: number;
			last: PlannedPriorityDto[];
			before: PercentileRangeDto;
			after: PercentileRangeDto;
			changesAnything: boolean;
	  }
	| {
			type: "tooNarrow";
			/** The smallest range near the asked one that fits the elements. */
			suggestion: PercentileRangeDto;
	  };
