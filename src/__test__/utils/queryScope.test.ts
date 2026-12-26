import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { queryScope } from "../../utils/queryScope";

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
