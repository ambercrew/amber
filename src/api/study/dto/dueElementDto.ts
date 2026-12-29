import { ElementId } from "../../../types/elements/elementId";

export interface DueElementDto {
	elementId: ElementId;
	title: string;
	/** When an element studied ahead is due; missing for one that is due. */
	aheadOf?: string;
}
