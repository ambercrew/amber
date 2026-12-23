import { act, renderHook } from "@testing-library/react";
import { listen } from "@tauri-apps/api/event";
import { STUDY_PROFILES_CHANGED_EVENT } from "../../api/study/events/studyProfilesChangedEvent";
import { searchElements } from "../../api/search/api/searchApi";
import { ElementFilter } from "../../api/savedSearches/dto/elementFilter";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { useElementSearch } from "../../hooks/useElementSearch";
import { DEFAULT_SEARCH_SORT } from "../../utils/searchSort";

vi.mock(import("../../api/search/api/searchApi"));

const NO_FILTERS: ElementFilter[] = [];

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
	return renderHook(() => useElementSearch(NO_FILTERS, DEFAULT_SEARCH_SORT));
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
			({ filters }) => useElementSearch(filters, DEFAULT_SEARCH_SORT),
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
});
