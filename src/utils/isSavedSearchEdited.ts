import deepEqual from "fast-deep-equal";
import { ElementFilter } from "../api/savedSearches/dto/elementFilter";
import { SavedSearchResponseDto } from "../api/savedSearches/dto/savedSearchResponseDto";
import { SearchSortDto } from "../api/search/dto/searchSortDto";
import { isSameSearchSort, savedSearchSort } from "./searchSort";

/**
 * Whether a loaded saved search's stored filters differ from the live ones;
 * `null` ("Untitled search") is never edited.
 */
export function isSavedSearchEdited(
	filters: ElementFilter[],
	loadedFilters: ElementFilter[] | null,
): boolean {
	if (!loadedFilters) return false;
	return !deepEqual(filters, loadedFilters);
}

/** Whether the live filters or sort differ from the loaded saved search's ("Edited"). */
export function isLoadedSearchEdited(
	filters: ElementFilter[],
	sort: SearchSortDto,
	loadedFilters: ElementFilter[] | null,
	loadedSavedSearch: SavedSearchResponseDto | null,
): boolean {
	return (
		isSavedSearchEdited(filters, loadedFilters) ||
		(loadedSavedSearch !== null &&
			!isSameSearchSort(sort, savedSearchSort(loadedSavedSearch)))
	);
}
