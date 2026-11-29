import { useCallback, useEffect, useRef, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import { ElementFilter } from "../api/savedSearches/dto/elementFilter";
import { searchElements } from "../api/search/api/searchApi";
import { SearchElementResultDto } from "../api/search/dto/searchElementResultDto";
import { SearchSortDto } from "../api/search/dto/searchSortDto";
import { SEARCH_DEBOUNCE_MS } from "../components/ElementFilters/constants";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../managers/syncEventManager";
import useApi from "./useApi";

/**
 * The elements matching `filters` (debounced) in `sort` order, searched again after a sync
 * or on `rerun`, and only while `enabled`.
 */
export function useElementSearch(
	filters: ElementFilter[],
	sort: SearchSortDto,
	enabled = true,
) {
	const { callApi, errorMessage } = useApi();
	const [results, setResults] = useState<SearchElementResultDto[]>([]);
	const [debouncedFilters] = useDebouncedValue(filters, SEARCH_DEBOUNCE_MS);
	// Searches can resolve out of order; only the latest may publish results.
	const latestSearchId = useRef(0);

	const rerun = useCallback(() => {
		if (!enabled) return Promise.resolve();
		const searchId = ++latestSearchId.current;
		return callApi(() =>
			searchElements({ filters: debouncedFilters, sort }),
		).then(found => {
			if (found && searchId === latestSearchId.current) setResults(found);
		});
	}, [enabled, callApi, debouncedFilters, sort]);

	useEffect(() => {
		void rerun();
	}, [rerun]);

	// Results can go stale after a sync pulls in changes from another device.
	useEffect(() => {
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			rerun,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				rerun,
			);
	}, [rerun]);

	return { results, errorMessage, rerun };
}
