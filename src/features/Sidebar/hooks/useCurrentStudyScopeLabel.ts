import { useCallback, useEffect, useState } from "react";
import { useWindowEvent } from "@mantine/hooks";
import { listSavedQueries } from "../../../api/savedQueries/api/savedQueriesApi";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import { useStudyScopeLabel } from "../../../components/QueryPicker/useStudyScopeLabel";
import useApi from "../../../hooks/useApi";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../managers/syncEventManager";
import { selectStudyScope } from "../../../stores/study/studySelectors";
import { SAVED_QUERIES_CHANGED } from "../../../types/events/savedQueriesChangedEvent";

/** The name of what the study queue is narrowed to, or `null` when it holds everything. */
export function useCurrentStudyScopeLabel(): string | null {
	const { callApi } = useApi();
	const scope = useAppSelector(selectStudyScope);
	const [savedQueries, setSavedQueries] = useState<SavedQueryResponseDto[]>(
		[],
	);
	const savedQueryId =
		scope?.type === "savedQuery" ? scope.savedQueryId : null;

	// Only a saved query's name needs fetching; refetch when it may be stale.
	const refresh = useCallback(() => {
		if (!savedQueryId) return Promise.resolve();
		return callApi(listSavedQueries).then(result => {
			if (result) setSavedQueries(result);
		});
	}, [savedQueryId, callApi]);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	// Renamed or deleted locally, or by another device.
	useWindowEvent(SAVED_QUERIES_CHANGED, () => void refresh());
	useEffect(() => {
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			refresh,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				refresh,
			);
	}, [refresh]);

	return useStudyScopeLabel(scope, savedQueries);
}
