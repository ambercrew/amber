import { ElementFilter } from "../../../api/savedQueries/dto/elementFilter";
import reducer, {
	browserLeft,
	browserOpenedWith,
	browserReset,
	browserRowsLeft,
} from "../../../stores/elementsBrowser/elementsBrowserReducer";

const REVIEWED: ElementFilter = {
	id: "1",
	field: "reviewedDate",
	operator: "on",
	days: null,
	from: "2026-03-14",
	to: null,
};

describe("elementsBrowserReducer", () => {
	it("Should remember the scroll position when the Browser is left", () => {
		// Arrange

		const state = reducer(undefined, { type: "init" });

		// Act

		const actual = reducer(
			state,
			browserLeft({ resets: state.resets, value: 500 }),
		);

		// Assert

		expect(actual.scrollTop).toBe(500);
	});

	it("Should ignore where the Browser was when it closes after a reset", () => {
		// Arrange

		const { resets } = reducer(undefined, { type: "init" });
		const state = reducer(undefined, browserReset());

		// Act

		const actual = [
			browserLeft({ resets, value: 500 }),
			browserRowsLeft({
				resets,
				value: [
					{ key: 0, index: 0, start: 0, end: 40, size: 40, lane: 0 },
				],
			}),
		].reduce(reducer, state);

		// Assert

		expect(actual.scrollTop).toBe(0);
		expect(actual.rowMeasurements).toEqual([]);
	});

	it("Should drop the loaded query, results and place when opened with other filters", () => {
		// Arrange

		const state = {
			...reducer(undefined, { type: "init" }),
			loadedSavedQueryId: "query-1",
			results: [],
			scrollTop: 500,
		};

		// Act

		const actual = reducer(state, browserOpenedWith([REVIEWED]));

		// Assert

		expect(actual.filters).toEqual([REVIEWED]);
		expect(actual.loadedSavedQueryId).toBeNull();
		expect(actual.results).toBeNull();
		expect(actual.scrollTop).toBe(0);
	});
});
