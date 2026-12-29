import { useCallback, useEffect, useRef, useState } from "react";
import { useDebouncedCallback, useWindowEvent } from "@mantine/hooks";
import { ELEMENT_CREATED_EVENT } from "../../../api/elements/events/elementCreatedEvent";
import { ELEMENT_DUE_CHANGED_EVENT } from "../../../api/study/events/elementDueChangedEvent";
import { ELEMENTS_RESTORED_EVENT } from "../../../api/trash/events/elementsRestoredEvent";
import { ELEMENTS_TRASHED_EVENT } from "../../../api/trash/events/elementsTrashedEvent";
import { getDueElements } from "../../../api/study/api/studyApi";
import useApi from "../../../hooks/useApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { useNewDay } from "../../../hooks/useNewDay";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { queueLoaded } from "../../../stores/study/studyReducer";
import {
	selectDaysAhead,
	selectStudyScope,
	selectStudyStatus,
} from "../../../stores/study/studySelectors";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../managers/syncEventManager";
import { PRIORITY_CHANGED } from "../../../types/events/priorityChangedEvent";
import { SAVED_QUERIES_CHANGED } from "../../../types/events/savedQueriesChangedEvent";
import { STUDY_SESSION_SETTINGS_CHANGED } from "../../../types/events/studySessionSettingsChangedEvent";

/** A big import announces elements by the thousand; they share one refresh. */
const CREATED_REFRESH_DELAY_MS = 200;

// Previews the due elements in the sidebar before a session starts; once one is running,
// only the session drives the queue. Returns whether they've loaded.
export function useDueElementsPreview() {
	const dispatch = useAppDispatch();
	const status = useAppSelector(selectStudyStatus);
	const scope = useAppSelector(selectStudyScope);
	const daysAhead = useAppSelector(selectDaysAhead);
	const { callApi } = useApi();

	const [loaded, setLoaded] = useState(false);

	const isStudying = status === "studying";
	// Fetches can resolve out of order (e.g. an old-scope event refresh racing
	// the new-scope effect); only the latest may publish its queue.
	const latestRequestId = useRef(0);

	function refresh() {
		const requestId = ++latestRequestId.current;
		void callApi(async () => {
			const queue = await getDueElements({
				studyScope: scope,
				daysAhead,
			});
			if (requestId === latestRequestId.current) {
				dispatch(queueLoaded(queue));
				setLoaded(true);
			}
		});
	}

	useEffect(() => {
		if (isStudying) return;
		refresh();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isStudying, scope, daysAhead, callApi, dispatch]);

	const refreshAfterCreation = useDebouncedCallback(() => {
		if (isStudying) return;
		refresh();
	}, CREATED_REFRESH_DELAY_MS);

	useTauriEvent(ELEMENT_CREATED_EVENT, refreshAfterCreation);

	// A trashed element is no longer due, though its schedule never changed.
	useTauriEvent(ELEMENTS_TRASHED_EVENT, () => {
		if (isStudying) return;
		refresh();
	});

	// Nor did a restored one's, which may be due again.
	useTauriEvent(ELEMENTS_RESTORED_EVENT, () => {
		if (isStudying) return;
		refresh();
	});

	useWindowEvent(PRIORITY_CHANGED, () => {
		if (isStudying) return;
		refresh();
	});

	useTauriEvent(ELEMENT_DUE_CHANGED_EVENT, () => {
		if (isStudying) return;
		refresh();
	});

	useWindowEvent(STUDY_SESSION_SETTINGS_CHANGED, () => {
		if (isStudying) return;
		refresh();
	});

	// What's due from today is due from midnight.
	useNewDay(() => {
		if (isStudying) return;
		refresh();
	});

	// A saved-query scope's filters may have changed, or it may be gone.
	useWindowEvent(SAVED_QUERIES_CHANGED, () => {
		if (isStudying || scope?.type !== "savedQuery") return;
		refresh();
	});

	const refreshOnSync = useCallback(() => {
		if (!isStudying) refresh();
		return Promise.resolve();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isStudying, scope, daysAhead, callApi, dispatch]);

	useEffect(() => {
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			refreshOnSync,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				refreshOnSync,
			);
	}, [refreshOnSync]);

	return loaded;
}
