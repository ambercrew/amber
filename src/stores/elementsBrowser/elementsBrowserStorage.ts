import {
	SearchSortDto,
	searchSortColumns,
} from "../../api/search/dto/searchSortDto";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { filterFieldMetas } from "../../components/ElementFilters/utils/filterFieldMeta";
import {
	DEFAULT_COLUMNS,
	knownColumns,
	SearchResultColumn,
} from "../../components/SearchResultsTable/searchResultColumns";
import { DEFAULT_SEARCH_SORT } from "../../utils/searchSort";

/** The Browser's search, kept on this device so it survives a restart. */
export interface SavedBrowserSearch {
	filters: ElementFilter[];
	sort: SearchSortDto;
	/** The results' columns beside Name. */
	columns: SearchResultColumn[];
	loadedSavedQueryId: string | null;
}

const KEY = "browser.search";

export const EMPTY_BROWSER_SEARCH: SavedBrowserSearch = {
	filters: [],
	sort: DEFAULT_SEARCH_SORT,
	columns: DEFAULT_COLUMNS,
	loadedSavedQueryId: null,
};

/** The last search, without anything another version of the app wrote that this one can't read. */
export function loadBrowserSearch(): SavedBrowserSearch {
	try {
		const saved = JSON.parse(
			localStorage.getItem(KEY) ?? "{}",
		) as Partial<SavedBrowserSearch> & {
			/** What `loadedSavedQueryId` was called before. */
			loadedSavedSearchId?: string | null;
		};
		const { filters, sort, columns, loadedSavedQueryId } = saved;
		return {
			filters: Array.isArray(filters)
				? filters.filter(filter =>
						filterFieldMetas.some(
							meta => meta.field === filter.field,
						),
					)
				: [],
			sort:
				sort && searchSortColumns.includes(sort.column)
					? sort
					: DEFAULT_SEARCH_SORT,
			columns: knownColumns(columns),
			loadedSavedQueryId:
				loadedSavedQueryId ?? saved.loadedSavedSearchId ?? null,
		};
	} catch {
		return EMPTY_BROWSER_SEARCH;
	}
}

export function saveBrowserSearch(search: SavedBrowserSearch): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(search));
	} catch {
		// Ignore quota failures: the search just won't outlive the session.
	}
}
