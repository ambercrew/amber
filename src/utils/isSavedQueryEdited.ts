import deepEqual from "fast-deep-equal";
import { ElementFilter } from "../api/savedQueries/dto/elementFilter";
import { SavedQueryResponseDto } from "../api/savedQueries/dto/savedQueryResponseDto";
import {
	knownColumns,
	SearchResultColumn,
} from "../components/SearchResultsTable/searchResultColumns";
import { SearchSortDto } from "../api/search/dto/searchSortDto";
import { isSameSearchSort, savedQuerySort } from "./searchSort";

/**
 * Whether a loaded saved query's stored filters differ from the live ones;
 * `null` (none loaded) is never edited.
 */
export function isSavedQueryEdited(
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

/** Whether the live filters, sort or columns differ from the loaded saved query's ("Edited"). */
export function isLoadedQueryEdited(
	filters: ElementFilter[],
	sort: SearchSortDto,
	columns: SearchResultColumn[],
	loadedFilters: ElementFilter[] | null,
	loadedSavedQuery: SavedQueryResponseDto | null,
): boolean {
	return (
		isSavedQueryEdited(filters, loadedFilters) ||
		(loadedSavedQuery !== null &&
			(!isSameSearchSort(sort, savedQuerySort(loadedSavedQuery)) ||
				!isSameColumns(
					columns,
					knownColumns(loadedSavedQuery.columns),
				)))
	);
}
