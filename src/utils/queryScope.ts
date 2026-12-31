import { SearchSortDto } from "../api/search/dto/searchSortDto";
import { ElementFilter } from "../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../api/savedQueries/dto/elementScopeDto";
import { isBlankFilter } from "../components/ElementFilters/utils/isBlankFilter";
import { isSavedQueryEdited } from "./isSavedQueryEdited";
import { isSameSearchSort } from "./searchSort";

/**
 * The scope a query stands for: the loaded saved query itself while its filters are unedited (sort and
 * columns don't affect a scope), else its filters, or `null`, everything, without any.
 */
export function queryScope(
	filters: ElementFilter[],
	loadedSavedQueryId: string | null,
	loadedFilters: ElementFilter[] | null,
): ElementScopeDto | null {
	if (
		loadedSavedQueryId &&
		loadedFilters &&
		!isSavedQueryEdited(filters, loadedFilters)
	)
		return { type: "savedQuery", savedQueryId: loadedSavedQueryId };
	const filledIn = withoutBlankFilters(filters);
	return filledIn.length > 0 ? { type: "custom", filters: filledIn } : null;
}

/**
 * `scope`, from `filters`, with their sort where it counts. A saved query stands for itself only while
 * `sort` is its own too, and `defaultSort` is left out, as elements come in that order anyway.
 */
export function withQuerySort(
	scope: ElementScopeDto | null,
	filters: ElementFilter[],
	sort: SearchSortDto,
	savedSort: SearchSortDto,
	defaultSort: SearchSortDto,
): ElementScopeDto | null {
	if (scope?.type === "savedQuery" && isSameSearchSort(sort, savedSort))
		return scope;
	if (isSameSearchSort(sort, defaultSort))
		return queryScope(filters, null, null);
	return { type: "custom", filters: withoutBlankFilters(filters), sort };
}

function withoutBlankFilters(filters: ElementFilter[]): ElementFilter[] {
	return filters.filter(filter => !isBlankFilter(filter));
}
