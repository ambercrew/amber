import { act, renderHook } from "@testing-library/react";
import {
	isSameQuery,
	useRecentCustomQueries,
} from "../../../components/QueryPicker/useRecentCustomQueries";
import { CustomScopeDto } from "../../../api/savedQueries/dto/elementScopeDto";

function nameQuery(value: string): CustomScopeDto {
	return {
		type: "custom",
		filters: [
			{
				id: crypto.randomUUID(),
				field: "name",
				operator: "contains",
				value,
			},
		],
	};
}

async function rememberAll(queries: CustomScopeDto[]) {
	const { result } = renderHook(() => useRecentCustomQueries());
	for (const query of queries) {
		act(() => result.current.remember(query));
	}
	// useLocalStorage syncs across instances a microtask later.
	await act(async () => {});
	return result;
}

describe("useRecentCustomQueries", () => {
	beforeEach(() => window.localStorage.clear());

	it("Should list the newest query first when several are remembered", async () => {
		// Arrange

		const rust = nameQuery("Rust");
		const french = nameQuery("French");

		// Act

		const result = await rememberAll([rust, french]);

		// Assert

		expect(result.current.recents).toEqual([french, rust]);
	});

	it("Should move a query to the top instead of repeating it when it is remembered again", async () => {
		// Arrange

		const rust = nameQuery("Rust");
		const french = nameQuery("French");

		// Act

		const result = await rememberAll([rust, french, nameQuery("Rust")]);

		// Assert

		expect(result.current.recents).toHaveLength(2);
		expect(
			isSameQuery(result.current.recents[0].filters, rust.filters),
		).toBe(true);
	});

	it("Should keep only the five newest queries when more are remembered", async () => {
		// Arrange

		const queries = ["a", "b", "c", "d", "e", "f"].map(nameQuery);

		// Act

		const result = await rememberAll(queries);

		// Assert

		expect(result.current.recents).toEqual(queries.slice(1).reverse());
	});

	it("Should not remember a query when it has no filters", async () => {
		// Arrange, Act

		const result = await rememberAll([{ type: "custom", filters: [] }]);

		// Assert

		expect(result.current.recents).toEqual([]);
	});

	it("Should list a query stored as only its filters when another is remembered", async () => {
		// Arrange

		const rust = nameQuery("Rust");
		const french: CustomScopeDto = {
			...nameQuery("French"),
			sort: { column: "due", direction: "asc" },
		};
		window.localStorage.setItem(
			"study.recent-custom-queries",
			JSON.stringify([rust.filters]),
		);

		// Act

		const result = await rememberAll([french]);

		// Assert

		expect(result.current.recents).toEqual([french, rust]);
	});

	it.each([
		["keep", "it is studied", false, { column: "due", direction: "asc" }],
		["drop", "it is searched without one", true, undefined],
	] as const)(
		"Should %s a query's stored sort when %s",
		async (_, __, sortCounts, expected) => {
			// Arrange

			const rust = nameQuery("Rust");
			const result = await rememberAll([
				{ ...rust, sort: { column: "due", direction: "asc" } },
			]);

			// Act

			act(() => result.current.remember(rust, sortCounts));
			await act(async () => {});

			// Assert

			expect(result.current.recents).toHaveLength(1);
			expect(result.current.recents[0].sort).toEqual(expected);
		},
	);
});
