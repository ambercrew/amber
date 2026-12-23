import { isSavedQueryEdited } from "../../utils/isSavedQueryEdited";
import { TagsFilter } from "../../api/savedQueries/dto/elementFilter";

const tagsFilter: TagsFilter = {
	id: "1",
	field: "tags",
	operator: "isAnyOf",
	tags: ["math"],
};

describe("isSavedQueryEdited", () => {
	it("Should return false when no saved query is loaded", () => {
		// Arrange

		const filters = [tagsFilter];

		// Act

		const actual = isSavedQueryEdited(filters, null);

		// Assert

		expect(actual).toBe(false);
	});

	it("Should return false when live filters match the loaded saved query's filters", () => {
		// Arrange

		const filters = [tagsFilter];
		const loadedFilters = [tagsFilter];

		// Act

		const actual = isSavedQueryEdited(filters, loadedFilters);

		// Assert

		expect(actual).toBe(false);
	});

	it("Should return true when live filters differ from the loaded saved query's filters", () => {
		// Arrange

		const filters = [tagsFilter];
		const loadedFilters: TagsFilter[] = [];

		// Act

		const actual = isSavedQueryEdited(filters, loadedFilters);

		// Assert

		expect(actual).toBe(true);
	});

	it("Should return false when filters are equal but their object keys are in a different order", () => {
		// Arrange

		const filters = [tagsFilter];
		const loadedFilters: TagsFilter[] = [
			{
				operator: tagsFilter.operator,
				tags: tagsFilter.tags,
				field: tagsFilter.field,
				id: tagsFilter.id,
			},
		];

		// Act

		const actual = isSavedQueryEdited(filters, loadedFilters);

		// Assert

		expect(actual).toBe(false);
	});
});
