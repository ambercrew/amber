import { useCallback, useEffect, useState } from "react";
import { useWindowEvent } from "@mantine/hooks";
import { listSavedQueries } from "../api/savedQueries/api/savedQueriesApi";
import { SavedQueryResponseDto } from "../api/savedQueries/dto/savedQueryResponseDto";
import useApi from "./useApi";
import { SAVED_QUERIES_CHANGED } from "../types/events/savedQueriesChangedEvent";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../managers/syncEventManager";

/**
 * Every saved query, refetched when one changes anywhere in the app or comes from a sync.
 * Loads nothing until `enabled`.
 */
export function useSavedQueryList(enabled = true) {
	const { callApi, errorMessage } = useApi();
	const [savedQueries, setSavedQueries] = useState<SavedQueryResponseDto[]>(
		[],
	);
	const [loaded, setLoaded] = useState(false);

	const refresh = useCallback(
		() =>
			callApi(listSavedQueries).then(result => {
				if (!result) return;
				setSavedQueries(result);
				setLoaded(true);
			}),
		[callApi],
	);

	useEffect(() => {
		if (enabled) void refresh();
	}, [enabled, refresh]);

	useWindowEvent(SAVED_QUERIES_CHANGED, () => {
		if (enabled) void refresh();
	});
	useEffect(() => {
		if (!enabled) return;
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			refresh,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				refresh,
			);
	}, [enabled, refresh]);

	return {
		savedQueries,
		setSavedQueries,
		loaded,
		errorMessage,
	};
}
