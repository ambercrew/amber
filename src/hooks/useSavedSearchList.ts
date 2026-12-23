import { useCallback, useEffect, useState } from "react";
import { useWindowEvent } from "@mantine/hooks";
import { listSavedSearches } from "../api/savedSearches/api/savedSearchesApi";
import { SavedSearchResponseDto } from "../api/savedSearches/dto/savedSearchResponseDto";
import useApi from "./useApi";
import { SAVED_SEARCHES_CHANGED } from "../types/events/savedSearchesChangedEvent";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../managers/syncEventManager";

/**
 * Every saved search, refetched when one changes anywhere in the app or comes from a sync.
 * Loads nothing until `enabled`.
 */
export function useSavedSearchList(enabled = true) {
	const { callApi, errorMessage } = useApi();
	const [savedSearches, setSavedSearches] = useState<
		SavedSearchResponseDto[]
	>([]);
	const [loaded, setLoaded] = useState(false);

	const refresh = useCallback(
		() =>
			callApi(listSavedSearches).then(result => {
				if (!result) return;
				setSavedSearches(result);
				setLoaded(true);
			}),
		[callApi],
	);

	useEffect(() => {
		if (enabled) void refresh();
	}, [enabled, refresh]);

	useWindowEvent(SAVED_SEARCHES_CHANGED, () => {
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
		savedSearches,
		setSavedSearches,
		loaded,
		errorMessage,
	};
}
