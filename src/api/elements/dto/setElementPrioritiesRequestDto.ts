import { ElementId } from "../../../types/elements/elementId";

export interface PriorityPlacementDto {
	elementId: ElementId;
	/** 1-based position among all elements once every placement is made. */
	position: number;
}

export interface SetElementPrioritiesRequestDto {
	placements: PriorityPlacementDto[];
}
