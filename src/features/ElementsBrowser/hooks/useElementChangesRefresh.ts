import { useDebouncedCallback, useDidUpdate } from "@mantine/hooks";
import { ELEMENT_DUE_CHANGED_EVENT } from "../../../api/study/events/elementDueChangedEvent";
import { ELEMENTS_SUSPENDED_EVENT } from "../../../api/study/events/elementsSuspendedEvent";
import { ELEMENTS_TRASHED_EVENT } from "../../../api/trash/events/elementsTrashedEvent";
import useAppSelector from "../../../hooks/useAppSelector";
import { useTauriEvent } from "../../../hooks/useTauriEvent";

/** One change can arrive as several events, and a big import as thousands; they share one refresh. */
const REFRESH_DELAY_MS = 200;

/** Calls `onRefresh` after elements change outside the Browser, as from the sidebar, the trash or the AI. */
export function useElementChangesRefresh(onRefresh: () => void) {
	const refresh = useDebouncedCallback(onRefresh, REFRESH_DELAY_MS);
	// Patched or reloaded whenever an element is created, renamed, moved, trashed or restored.
	const tree = useAppSelector(state => state.elements.tree);
	useDidUpdate(refresh, [tree]);
	// Trashing outside the sidebar, by the AI, doesn't touch the tree at once.
	useTauriEvent(ELEMENTS_TRASHED_EVENT, refresh);
	useTauriEvent(ELEMENT_DUE_CHANGED_EVENT, refresh);
	useTauriEvent(ELEMENTS_SUSPENDED_EVENT, refresh);
}
