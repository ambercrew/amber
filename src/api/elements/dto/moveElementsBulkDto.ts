import { ElementId } from "../../../types/elements/elementId";

export interface MoveElementsBulkRequestDto {
	elementIds: ElementId[];
	/** `null` for the top level. */
	targetId: ElementId | null;
}

export interface MoveElementsBulkResponseDto {
	moved: number;
	/** Those that are the target or hold it, so they can't go inside it. */
	refused: number;
}
