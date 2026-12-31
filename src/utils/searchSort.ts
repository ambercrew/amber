import {
	SearchSortColumn,
	SearchSortDto,
} from "../api/search/dto/searchSortDto";
import { SavedQueryResponseDto } from "../api/savedQueries/dto/savedQueryResponseDto";
import { searchResultColumns } from "../components/SearchResultsTable/searchResultColumns";

export const DEFAULT_SEARCH_SORT: SearchSortDto = {
	column: "name",
	direction: "asc",
};

/** The global search's order without a query. */
export const RECENTLY_MODIFIED_SORT: SearchSortDto = {
	column: "modified",
	direction: "desc",
};

/** Such as "by last reviewed", to follow what is sorted. */
export function searchSortLabel({ column }: SearchSortDto): string {
	const label =
		searchResultColumns.find(({ id }) => id === column)?.label ?? "Name";
	return `by ${label.toLowerCase()}`;
}

/** Clicking the sorted column flips it; any other column starts ascending. */
export function nextSearchSort(
	current: SearchSortDto,
	column: SearchSortColumn,
): SearchSortDto {
	if (current.column !== column) return { column, direction: "asc" };
	return {
		column,
		direction: current.direction === "asc" ? "desc" : "asc",
	};
}

export function savedQuerySort(savedQuery: SavedQueryResponseDto) {
	return savedQuery.sort ?? DEFAULT_SEARCH_SORT;
}

export function isSameSearchSort(a: SearchSortDto, b: SearchSortDto) {
	return a.column === b.column && a.direction === b.direction;
}
