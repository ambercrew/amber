import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { queryScope, withQuerySort } from "../../utils/queryScope";

const NAME: ElementFilter = {
	id: "1",
	field: "name",
	operator: "contains",
	value: "rust",
};
const BLANK: ElementFilter = {
	id: "2",
	field: "tags",
	operator: "isAnyOf",
	tags: [],
};

describe("queryScope", () => {
	it.each<
		[
			string,
			ElementFilter[],
			string | null,
			ElementFilter[] | null,
			ElementScopeDto | null,
		]
	>([
		["nothing is filtered", [], null, null, null],
		["the only filter is blank", [BLANK], null, null, null],
		[
			"a filter is blank",
			[NAME, BLANK],
			null,
			null,
			{ type: "custom", filters: [NAME] },
		],
		[
			"the saved query is unedited",
			[NAME],
			"query-1",
			[NAME],
			{ type: "savedQuery", savedQueryId: "query-1" },
		],
		[
			"the saved query is edited",
			[NAME],
			"query-1",
			[],
			{ type: "custom", filters: [NAME] },
		],
	])(
		"Should return the matching scope when %s",
		(_, filters, savedQueryId, loadedFilters, expected) => {
			// Act

			const actual = queryScope(filters, savedQueryId, loadedFilters);

			// Assert

			expect(actual).toEqual(expected);
		},
	);
});

describe("withQuerySort", () => {
	const SAVED_SORT: SearchSortDto = { column: "due", direction: "asc" };
	const DEFAULT_SORT: SearchSortDto = {
		column: "modified",
		direction: "desc",
	};
	const PRIORITY: SearchSortDto = { column: "priority", direction: "asc" };
	const SAVED: ElementScopeDto = {
		type: "savedQuery",
		savedQueryId: "query-1",
	};

	it.each<
		[
			string,
			ElementScopeDto | null,
			ElementFilter[],
			SearchSortDto,
			ElementScopeDto | null,
		]
	>([
		["the saved query keeps its sort", SAVED, [NAME], SAVED_SORT, SAVED],
		[
			"the saved query is sorted differently",
			SAVED,
			[NAME],
			PRIORITY,
			{ type: "custom", filters: [NAME], sort: PRIORITY },
		],
		[
			"the saved query is sorted by the default",
			SAVED,
			[NAME],
			DEFAULT_SORT,
			{ type: "custom", filters: [NAME] },
		],
		[
			"only a sort is picked",
			null,
			[BLANK],
			PRIORITY,
			{ type: "custom", filters: [], sort: PRIORITY },
		],
		["nothing is picked", null, [], DEFAULT_SORT, null],
	])(
		"Should return the matching scope when %s",
		(_, scope, filters, sort, expected) => {
			// Act

			const actual = withQuerySort(
				scope,
				filters,
				sort,
				SAVED_SORT,
				DEFAULT_SORT,
			);

			// Assert

			expect(actual).toEqual(expected);
		},
	);
});
