import deepEqual from "fast-deep-equal";
import { ElementFilter } from "../api/savedSearches/dto/elementFilter";
import { SavedSearchResponseDto } from "../api/savedSearches/dto/savedSearchResponseDto";
import {
	knownColumns,
	SearchResultColumn,
} from "../components/SearchResultsTable/searchResultColumns";
import { SearchSortDto } from "../api/search/dto/searchSortDto";
import { isSameSearchSort, savedSearchSort } from "./searchSort";

/**
 * Whether a loaded saved search's stored filters differ from the live ones;
 * `null` (none loaded) is never edited.
 */
export function isSavedSearchEdited(
	filters: ElementFilter[],
	loadedFilters: ElementFilter[] | null,
): boolean {
	if (!loadedFilters) return false;
	return !deepEqual(filters, loadedFilters);
}

/** Compared in the table's order, as they're picked in any. */
function isSameColumns(a: SearchResultColumn[], b: SearchResultColumn[]) {
	return deepEqual(knownColumns(a), knownColumns(b));
}

/** Whether the live filters, sort or columns differ from the loaded saved search's ("Edited"). */
export function isLoadedSearchEdited(
	filters: ElementFilter[],
	sort: SearchSortDto,
	columns: SearchResultColumn[],
	loadedFilters: ElementFilter[] | null,
	loadedSavedSearch: SavedSearchResponseDto | null,
): boolean {
	return (
		isSavedSearchEdited(filters, loadedFilters) ||
		(loadedSavedSearch !== null &&
			(!isSameSearchSort(sort, savedSearchSort(loadedSavedSearch)) ||
				!isSameColumns(
					columns,
					knownColumns(loadedSavedSearch.columns),
				)))
	);
}
