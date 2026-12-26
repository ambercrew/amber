import { useWindowEvent } from "@mantine/hooks";
import { loadElementDetailsAction } from "../stores/elementDetails/elementDetailsActions";
import { selectCurrentElement } from "../stores/elements/elementsSelectors";
import { PRIORITY_CHANGED } from "../types/events/priorityChangedEvent";
import useAppDispatch from "./useAppDispatch";
import useAppSelector from "./useAppSelector";

/** Reloads the open element's details when priorities change elsewhere, e.g. on undoing a bulk change. */
export function usePriorityChangedRefresh() {
	const dispatch = useAppDispatch();
	const elementId = useAppSelector(selectCurrentElement)?.data.meta.elementId;

	useWindowEvent(PRIORITY_CHANGED, () => {
		if (elementId) void dispatch(loadElementDetailsAction(elementId));
	});
}
