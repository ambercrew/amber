import { ElementFilter } from "../../../api/savedQueries/dto/elementFilter";
import { resetElementsBrowser } from "../../../stores/elementsBrowser/elementsBrowserActions";
import {
	EMPTY_BROWSER_SEARCH,
	loadBrowserSearch,
	saveBrowserSearch,
} from "../../../stores/elementsBrowser/elementsBrowserStorage";
import { setupStore } from "../../../stores/store";

const FILTER: ElementFilter = {
	id: "filter-1",
	field: "name",
	operator: "contains",
	value: "Rust",
};

describe("elementsBrowserStorage", () => {
	it("Should start the store from the last search when the app restarts", () => {
		// Arrange

		saveBrowserSearch({
			filters: [FILTER],
			sort: { column: "lapses", direction: "desc" },
			columns: ["status", "lapses"],
			loadedSavedQueryId: "saved-1",
		});

		// Act

		const { elementsBrowser } = setupStore().getState();

		// Assert

		expect(elementsBrowser).toEqual({
			filters: [FILTER],
			sort: { column: "lapses", direction: "desc" },
			columns: ["status", "lapses"],
			loadedSavedQueryId: "saved-1",
			selectedIds: [],
			narrowColumnPick: null,
			results: null,
			scrollTop: 0,
			rowMeasurements: [],
			resets: 0,
		});
	});

	it("Should drop filters and sorts it doesn't know when another version saved them", () => {
		// Arrange

		localStorage.setItem(
			"browser.search",
			JSON.stringify({
				filters: [FILTER, { id: "x", field: "fromTheFuture" }],
				sort: { column: "fromTheFuture", direction: "asc" },
				columns: ["fromTheFuture", ...EMPTY_BROWSER_SEARCH.columns],
			}),
		);

		// Act

		const actual = loadBrowserSearch();

		// Assert

		expect(actual).toEqual({ ...EMPTY_BROWSER_SEARCH, filters: [FILTER] });
	});

	it("Should keep the loaded saved query when it was stored under its old name", () => {
		// Arrange

		localStorage.setItem(
			"browser.search",
			JSON.stringify({ loadedSavedSearchId: "saved-1" }),
		);

		// Act

		const actual = loadBrowserSearch();

		// Assert

		expect(actual.loadedSavedQueryId).toBe("saved-1");
	});

	it("Should return an empty search when the saved one can't be read", () => {
		// Arrange

		localStorage.setItem("browser.search", "{broken");

		// Act

		const actual = loadBrowserSearch();

		// Assert

		expect(actual).toEqual(EMPTY_BROWSER_SEARCH);
	});

	it("Should forget the search when the database changes", () => {
		// Arrange

		saveBrowserSearch({ ...EMPTY_BROWSER_SEARCH, filters: [FILTER] });
		const store = setupStore();

		// Act

		store.dispatch(resetElementsBrowser());

		// Assert

		expect(store.getState().elementsBrowser.filters).toEqual([]);
		expect(loadBrowserSearch()).toEqual(EMPTY_BROWSER_SEARCH);
	});
});
