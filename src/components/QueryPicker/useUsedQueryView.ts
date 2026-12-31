import { useLocalStorage } from "@mantine/hooks";
import deepEqual from "fast-deep-equal";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import {
	knownColumns,
	SearchResultColumn,
} from "../SearchResultsTable/searchResultColumns";

/** How the query builder's table was sorted and which columns it showed. */
export interface QueryView {
	sort: SearchSortDto;
	columns: SearchResultColumn[];
}

/**
 * The view the picker's query was last used with, kept on this device for the builder to open on again.
 * `null` once another query is picked or the saved query's own view, `savedView`, has changed.
 */
export function useUsedQueryView(
	storageKey: string,
	scope: ElementScopeDto | null,
	savedView: QueryView | null,
) {
	const [used, setUsed] = useLocalStorage<{
		scope: ElementScopeDto | null;
		savedView: QueryView | null;
		view: QueryView;
	} | null>({
		key: `query-picker.${storageKey}.view`,
		defaultValue: null,
		getInitialValueInEffect: false,
	});

	const view =
		used &&
		deepEqual(used.scope, scope) &&
		deepEqual(used.savedView, savedView)
			? { ...used.view, columns: knownColumns(used.view.columns) }
			: null;

	return { view, setUsed };
}
