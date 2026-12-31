import { getElementDetails } from "../../api/elements/api/elementsApi";
import { ElementId } from "../../types/elements/elementId";
import { AppDispatch, RootState } from "../store";
import { setElementDetails } from "./elementDetailsReducer";

/** Reloads the open element's details, unless another has been opened by the time they arrive. */
export function loadElementDetailsAction(elementId: ElementId) {
	return async (dispatch: AppDispatch, getState: () => RootState) => {
		const details = await getElementDetails(elementId);
		const current = getState().elements.currentElement?.data.meta.elementId;
		if (current?.id !== elementId.id) return;
		dispatch(setElementDetails({ elementId, details }));
	};
}
