import { act, renderHook } from "@testing-library/react";
import { listen } from "@tauri-apps/api/event";
import { STUDY_PROFILES_CHANGED_EVENT } from "../../api/study/events/studyProfilesChangedEvent";
import { searchElements } from "../../api/search/api/searchApi";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { useElementSearch } from "../../hooks/useElementSearch";
import { DEFAULT_SEARCH_SORT } from "../../utils/searchSort";
import {
	DEFAULT_COLUMNS,
	SearchResultColumn,
} from "../../components/SearchResultsTable/searchResultColumns";

vi.mock(import("../../api/search/api/searchApi"));

const NO_FILTERS: ElementFilter[] = [];
const NAME_FILTERS: ElementFilter[] = [
	{ id: "1", field: "name", operator: "contains", value: "rust" },
];

async function advance(ms: number) {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
}

function renderSearch(searchMs: number) {
	vi.mocked(searchElements).mockImplementation(
		() =>
			new Promise<SearchElementResultDto[]>(resolve =>
				setTimeout(() => resolve([]), searchMs),
			),
	);
	return renderHook(
		({ filters, columns }) =>
			useElementSearch(filters, DEFAULT_SEARCH_SORT, columns),
		{ initialProps: { filters: NO_FILTERS, columns: DEFAULT_COLUMNS } },
	);
}

describe("useElementSearch", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("Should be slow only until the results arrive when a search takes long", async () => {
		// Arrange

		const { result } = renderSearch(1000);

		// Act

		await advance(400);
		const early = result.current.slow;
		await advance(200);
		const late = result.current.slow;
		await advance(500);

		// Assert

		expect([early, late, result.current.slow]).toEqual([
			false,
			true,
			false,
		]);
	});

	it("Should never be slow when a search is quick", async () => {
		// Arrange

		const { result } = renderSearch(100);

		// Act

		await advance(550);

		// Assert

		expect(result.current.slow).toBe(false);
		expect(result.current.loaded).toBe(true);
	});

	it("Should search at once for the first change and once more for the rest when filters change in a burst", async () => {
		// Arrange

		vi.mocked(searchElements).mockResolvedValue([]);
		const nameFilter = (value: string): ElementFilter[] => [
			{ id: "1", field: "name", operator: "contains", value },
		];
		const { rerender } = renderHook(
			({ filters }) =>
				useElementSearch(filters, DEFAULT_SEARCH_SORT, DEFAULT_COLUMNS),
			{ initialProps: { filters: NO_FILTERS } },
		);
		await advance(1000);
		vi.mocked(searchElements).mockClear();

		// Act

		for (const value of ["r", "ru", "rus", "rust"]) {
			rerender({ filters: nameFilter(value) });
			await advance(50);
		}
		await advance(1000);

		// Assert

		expect(
			vi.mocked(searchElements).mock.calls.map(([dto]) => dto.filters),
		).toEqual([nameFilter("r"), nameFilter("rust")]);
	});

	it("Should keep the results without searching when a filter without a value is added", async () => {
		// Arrange

		const { result, rerender } = renderSearch(100);
		await advance(1000);
		vi.mocked(searchElements).mockClear();
		const { results } = result.current;

		// Act

		rerender({
			filters: [
				{ id: "1", field: "tags", operator: "isAnyOf", tags: [] },
			],
			columns: DEFAULT_COLUMNS,
		});
		await advance(1000);

		// Assert

		expect(searchElements).not.toHaveBeenCalled();
		expect(result.current.results).toBe(results);
	});

	it("Should show new columns only with the new results when the filters change too", async () => {
		// Arrange

		const { result, rerender } = renderSearch(100);
		await advance(1000);
		const columns: SearchResultColumn[] = ["due"];

		// Act

		rerender({ filters: NAME_FILTERS, columns });
		await advance(50);
		const whileSearching = result.current.shownColumns;
		await advance(100);

		// Assert

		expect(whileSearching).toBe(DEFAULT_COLUMNS);
		expect(result.current.shownColumns).toBe(columns);
	});

	it("Should show new columns when the search for the new filters fails", async () => {
		// Arrange

		const { result, rerender } = renderSearch(100);
		await advance(1000);
		vi.mocked(searchElements).mockRejectedValue(new Error("Failed"));
		const columns: SearchResultColumn[] = ["due"];

		// Act

		rerender({ filters: NAME_FILTERS, columns });
		await advance(50);

		// Assert

		expect(result.current.shownColumns).toBe(columns);
	});

	it("Should show new columns at once when only the columns change", async () => {
		// Arrange

		const { result, rerender } = renderSearch(100);
		await advance(1000);
		const columns: SearchResultColumn[] = ["studyProfile"];

		// Act

		rerender({ filters: NO_FILTERS, columns });

		// Assert

		expect(result.current.shownColumns).toBe(columns);
	});

	it("Should search again when the study profiles change", async () => {
		// Arrange

		renderSearch(10);
		await advance(50);
		const searches = vi.mocked(searchElements).mock.calls.length;
		const subscriptions = vi
			.mocked(listen)
			.mock.calls.filter(
				([event]) => event === STUDY_PROFILES_CHANGED_EVENT,
			);
		const [, notify] = subscriptions[subscriptions.length - 1];

		// Act

		notify({
			event: STUDY_PROFILES_CHANGED_EVENT,
			id: 1,
			payload: null,
		});
		await advance(50);

		// Assert

		expect(searchElements).toHaveBeenCalledTimes(searches + 1);
	});

	it("Should drop the error when a later search succeeds", async () => {
		// Arrange

		vi.mocked(searchElements).mockRejectedValue(new Error("Failed"));
		const { result } = renderHook(() =>
			useElementSearch(NO_FILTERS, DEFAULT_SEARCH_SORT, DEFAULT_COLUMNS),
		);
		await advance(50);
		const failed = result.current.errorMessage;
		vi.mocked(searchElements).mockResolvedValue([]);

		// Act

		await act(() => result.current.rerun());

		// Assert

		expect(failed).toContain("Failed");
		expect(result.current.errorMessage).toBeNull();
	});

	it("Should show no error when an outdated search fails after a newer one succeeded", async () => {
		// Arrange

		const { result } = renderSearch(10);
		await advance(50);
		vi.mocked(searchElements).mockImplementationOnce(
			() =>
				new Promise((_, reject) =>
					setTimeout(() => reject(new Error("Failed")), 100),
				),
		);

		// Act

		act(() => {
			void result.current.rerun();
			void result.current.rerun();
		});
		await advance(200);

		// Assert

		expect(result.current.errorMessage).toBeNull();
	});
});
