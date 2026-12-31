import { RootState } from "../store";

export const selectRequestedElementId = (state: RootState) =>
	state.requestedElement.elementId;
