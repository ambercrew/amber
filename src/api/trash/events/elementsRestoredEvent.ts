import { ElementId } from "../../../types/elements/elementId";

export const ELEMENTS_RESTORED_EVENT = "elementsRestored";

export interface ElementsRestoredEventDto {
	elementIds: ElementId[];
}
