import {
	DateFilter,
	ElementFilterField,
} from "../../../../api/savedQueries/dto/elementFilter";
import { createDefaultFilter } from "../../../../components/ElementFilters/utils/createDefaultFilter";
import { isBlankFilter } from "../../../../components/ElementFilters/utils/isBlankFilter";

const DUE: DateFilter = {
	id: "1",
	field: "dueDate",
	operator: "today",
	days: null,
	from: null,
	to: null,
};

describe("isBlankFilter", () => {
	it.each<[ElementFilterField, boolean]>([
		["name", true],
		["content", true],
		["tags", true],
		["status", true],
		["elementType", true],
		["cardType", true],
		["bibliographicalSource", true],
		["studyProfile", true],
		["descendantOf", true],
		["dueDate", false],
		["createdDate", false],
		["priority", false],
		["lapses", false],
	])(
		"Should tell whether it still needs a value when a %s filter was just added",
		(field, expected) => {
			// Arrange

			const filter = createDefaultFilter(field);

			// Act

			const actual = isBlankFilter(filter);

			// Assert

			expect(actual).toBe(expected);
		},
	);

	it.each<[Partial<DateFilter>, boolean]>([
		[{ operator: "before" }, true],
		[{ operator: "before", from: "2026-01-01" }, false],
		[{ operator: "on" }, true],
		[{ operator: "on", from: "2026-01-01" }, false],
		[{ operator: "between" }, true],
		[{ operator: "between", from: "2026-01-01" }, true],
		[{ operator: "between", from: "2026-01-01", to: "2026-01-31" }, false],
		[{ operator: "never" }, false],
	])(
		"Should tell whether a date is missing when the filter is %o",
		(changes, expected) => {
			// Arrange

			const filter = { ...DUE, ...changes };

			// Act

			const actual = isBlankFilter(filter);

			// Assert

			expect(actual).toBe(expected);
		},
	);
});
