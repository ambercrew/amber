import { useCallback, useEffect, useRef, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import deepEqual from "fast-deep-equal";
import { ElementFilter } from "../api/savedQueries/dto/elementFilter";
import { searchElements } from "../api/search/api/searchApi";
import { SearchElementResultDto } from "../api/search/dto/searchElementResultDto";
import { STUDY_PROFILES_CHANGED_EVENT } from "../api/study/events/studyProfilesChangedEvent";
import { SearchSortDto } from "../api/search/dto/searchSortDto";
import {
	CONTENT_SEARCH_DEBOUNCE_MS,
	SEARCH_DEBOUNCE_MS,
} from "../components/ElementFilters/constants";
import { isBlankFilter } from "../components/ElementFilters/utils/isBlankFilter";
import { SearchResultColumn } from "../components/SearchResultsTable/searchResultColumns";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../managers/syncEventManager";
import useApi from "./useApi";
import { useTauriEvent } from "./useTauriEvent";

/** Most searches finish sooner, so a loader would only flash. */
const SLOW_SEARCH_MS = 500;

/**
 * The elements matching `allFilters` (debounced) in `sort` order, searched again after a sync,
 * a change to the study profiles or on `rerun`, and only while `enabled`, with what `columns` need.
 * Filters still without a value are left out. `initialResults`, from an earlier search, are shown until
 * the first one here finishes.
 */
export function useElementSearch(
	allFilters: ElementFilter[],
	sort: SearchSortDto,
	columns: SearchResultColumn[],
	{
		enabled = true,
		initialResults = null,
	}: {
		enabled?: boolean;
		initialResults?: SearchElementResultDto[] | null;
	} = {},
) {
	// A narrow table shows the sorted column, picked or not.
	const includeStudyProfile =
		columns.includes("studyProfile") || sort.column === "studyProfile";
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const filledIn = allFilters.filter(filter => !isBlankFilter(filter));
	const [keptFilters, setKeptFilters] = useState(filledIn);
	// The same array while they say the same, so adding or removing a blank one doesn't search again.
	const filters = deepEqual(filledIn, keptFilters) ? keptFilters : filledIn;
	if (filters !== keptFilters) setKeptFilters(filters);
	const [results, setResults] = useState(initialResults ?? []);
	const [loaded, setLoaded] = useState(initialResults !== null);
	const [searched, setSearched] = useState({ filters, sort });
	const [shownColumns, setShownColumns] = useState(columns);
	// Loading or clearing a saved query changes both, and its columns shouldn't show with the old rows.
	const upToDate = searched.filters === filters && searched.sort === sort;
	if (upToDate && shownColumns !== columns) setShownColumns(columns);
	const [searching, setSearching] = useState(false);
	const [searchingForLong] = useDebouncedValue(searching, SLOW_SEARCH_MS);
	// A single change searches at once; only a burst, like typing, waits for its end.
	const [debouncedFilters] = useDebouncedValue(
		filters,
		filters.some(filter => filter.field === "content")
			? CONTENT_SEARCH_DEBOUNCE_MS
			: SEARCH_DEBOUNCE_MS,
		{ leading: true },
	);
	// Searches can resolve out of order; only the latest may publish results.
	const latestSearchId = useRef(0);

	const rerun = useCallback(() => {
		if (!enabled) return Promise.resolve();
		const searchId = ++latestSearchId.current;
		return callApi(async () => {
			setSearching(true);
			try {
				return await searchElements({
					filters: debouncedFilters,
					sort,
					...(includeStudyProfile && { includeStudyProfile }),
				});
			} catch (error) {
				// A newer search's outcome is the one to show.
				if (searchId === latestSearchId.current) throw error;
			}
		}).then(found => {
			if (searchId !== latestSearchId.current) return;
			setSearching(false);
			setSearched({ filters: debouncedFilters, sort });
			if (!found) return;
			clearErrorMessage();
			setResults(found);
			setLoaded(true);
		});
	}, [
		enabled,
		callApi,
		clearErrorMessage,
		debouncedFilters,
		sort,
		includeStudyProfile,
	]);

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

	// Deleting a profile or changing the default one changes which profile an element uses.
	useTauriEvent(STUDY_PROFILES_CHANGED_EVENT, () => void rerun());

	return {
		results,
		/** The columns to show `results` with: `columns`, once a search for new filters or sort finishes. */
		shownColumns,
		/** Whether `results` come from a search yet, rather than still being empty. */
		loaded,
		/** Whether a search is running and has been for a while. */
		slow: searching && searchingForLong,
		errorMessage,
		rerun,
	};
}
