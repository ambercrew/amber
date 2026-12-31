import { useCallback } from "react";
import { useLocalStorage } from "@mantine/hooks";
import { CustomScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";

const MAX_RECENT_QUERIES = 5;

/** Only the filters, as stored before queries kept their sort. */
type StoredQuery = CustomScopeDto | ElementFilter[];

function toScope(stored: StoredQuery): CustomScopeDto {
	return Array.isArray(stored) ? { type: "custom", filters: stored } : stored;
}

function withoutIds(filters: ElementFilter[]): string {
	return JSON.stringify(filters.map(({ id: _id, ...rest }) => rest));
}

/** Whether two queries filter the same way, ignoring the filters' ids. */
export function isSameQuery(a: ElementFilter[], b: ElementFilter[]): boolean {
	return withoutIds(a) === withoutIds(b);
}

/** The last few custom queries used, newest first, kept on this device. */
export function useRecentCustomQueries() {
	const [stored, setStored] = useLocalStorage<StoredQuery[]>({
		key: "study.recent-custom-queries",
		defaultValue: [],
		getInitialValueInEffect: false,
	});
	// Guards against a hand-edited or outdated value.
	const recents = Array.isArray(stored) ? stored.map(toScope) : [];

	/** Unless `sortCounts`, as it doesn't for studying, a query without a sort keeps the one it was stored with. */
	const remember = useCallback(
		(query: CustomScopeDto, sortCounts = false) => {
			// One without filters covers everything, which needs no shortcut.
			if (query.filters.length === 0) return;
			setStored(current => {
				const recents = Array.isArray(current)
					? current.map(toScope)
					: [];
				const isStored = (recent: CustomScopeDto) =>
					isSameQuery(recent.filters, query.filters);
				const sort =
					query.sort ??
					(sortCounts ? undefined : recents.find(isStored)?.sort);
				return [
					{ ...query, sort },
					...recents.filter(recent => !isStored(recent)),
				].slice(0, MAX_RECENT_QUERIES);
			});
		},
		[setStored],
	);

	return { recents, remember };
}
