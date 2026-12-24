import { ElementFilter } from "../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../api/savedQueries/dto/elementScopeDto";
import { isBlankFilter } from "../components/ElementFilters/utils/isBlankFilter";
import { isSavedQueryEdited } from "./isSavedQueryEdited";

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
	const filledIn = filters.filter(filter => !isBlankFilter(filter));
	return filledIn.length > 0 ? { type: "custom", filters: filledIn } : null;
}
