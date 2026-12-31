import { SEARCH_RESULT_DEFAULTS } from "../../../../test-utils/searchResultDefaults";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	createSavedQuery,
	getSavedQueryFilters,
	listSavedQueries,
} from "../../../../../api/savedQueries/api/savedQueriesApi";
import { listBibliographicalSources } from "../../../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { listStudyProfiles } from "../../../../../api/study/api/studyProfileApi";
import { SavedQueryResponseDto } from "../../../../../api/savedQueries/dto/savedQueryResponseDto";
import {
	searchContent,
	searchElements,
} from "../../../../../api/search/api/searchApi";
import { SearchContentResponseDto } from "../../../../../api/search/dto/searchContentResponseDto";
import GlobalSearchPanel from "../../../../../features/Sidebar/components/GlobalSearch/GlobalSearchPanel";
import { setupStore } from "../../../../../stores/store";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../api/search/api/searchApi"));
vi.mock(import("../../../../../api/savedQueries/api/savedQueriesApi"));
vi.mock(import("../../../../../api/study/api/studyProfileApi"));
vi.mock(
	import("../../../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);

const RUST: SavedQueryResponseDto = {
	id: "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10",
	createdAt: "2026-01-01T00:00:00Z",
	modifiedAt: "2026-01-01T00:00:00Z",
	name: "Rust cards",
	sort: null,
	columns: null,
};

const RESPONSE: SearchContentResponseDto = {
	elements: [
		{
			elementId: { type: "learningAsset", id: "asset-1" },
			name: "Biology",
			matches: [
				{ index: 0, before: "the ", text: "synth", after: "esis" },
				{ index: 1, before: "photo", text: "synth", after: "" },
			],
		},
		{
			elementId: { type: "card", id: "card-1" },
			name: "Plants",
			matches: [{ index: 0, before: "", text: "Synth", after: "" }],
		},
	],
	truncated: false,
	sort: null,
};

describe("GlobalSearchPanel", () => {
	beforeEach(() => {
		vi.mocked(searchContent).mockResolvedValue(RESPONSE);
		vi.mocked(listSavedQueries).mockResolvedValue([RUST]);
		vi.mocked(listStudyProfiles).mockResolvedValue([]);
		vi.mocked(listBibliographicalSources).mockResolvedValue([]);
	});

	it("Should show the result count and each element's matches when a query is typed", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);

		// Assert

		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveTextContent(
				"3 results in 2 elements",
			),
		);
		expect(searchContent).toHaveBeenLastCalledWith({
			query: "synth",
			caseSensitive: false,
			scope: null,
		});
		expect(screen.getByText("Biology")).toBeInTheDocument();
		expect(screen.getByText("Plants")).toBeInTheDocument();
		expect(screen.getAllByText(/^synth$/i)).toHaveLength(3);
	});

	it("Should open the element on that match when a match is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const store = setupStore();
		renderWithProviders(<GlobalSearchPanel />, { store });
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveTextContent(
				"3 results in 2 elements",
			),
		);

		// Act

		await user.click(screen.getByText("photo"));

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"asset-1",
		);
		expect(store.getState().search).toMatchObject({
			opened: true,
			query: "synth",
			pendingMatch: {
				elementId: { type: "learningAsset", id: "asset-1" },
				index: 1,
			},
		});
	});

	it.each([
		["Biology, 2 matches", "Biology"],
		["photosynth", "photosynth"],
	])(
		"Should show the whole text in a tooltip when the row '%s' is hovered",
		async (name, tooltip) => {
			// Arrange

			const user = userEvent.setup();
			renderWithProviders(<GlobalSearchPanel />);
			await user.type(
				screen.getByRole("textbox", { name: "Search in all elements" }),
				"synth",
			);
			const row = await screen.findByRole("button", { name });

			// Act

			await user.hover(within(row).getByText(/^(Biology|photo)/));

			// Assert

			expect(await screen.findByRole("tooltip")).toHaveTextContent(
				tooltip,
			);
		},
	);

	it("Should hide an element's matches when its row is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveTextContent(
				"3 results in 2 elements",
			),
		);

		// Act

		await user.click(screen.getByText("Biology"));

		// Assert

		expect(screen.queryByText("photo")).not.toBeInTheDocument();
		expect(screen.getAllByText(/^synth$/i)).toHaveLength(1);
	});

	it("Should collapse an element's matches when its row is pressed with Enter", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		const row = await screen.findByRole("button", {
			name: "Biology, 2 matches",
		});
		row.focus();

		// Act

		await user.keyboard("{Enter}");

		// Assert

		expect(row).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByText("photo")).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Plants, 1 match" }),
		).toHaveAttribute("aria-expanded", "true");
	});

	it("Should open the element on that match when a match is pressed with Enter", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		const match = await screen.findByRole("button", {
			name: "photosynth",
		});
		match.focus();

		// Act

		await user.keyboard("{Enter}");

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"asset-1",
		);
	});

	it("Should say the results were cut short when the backend truncated them", async () => {
		// Arrange

		vi.mocked(searchContent).mockResolvedValue({
			...RESPONSE,
			truncated: true,
		});
		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);

		// Assert

		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveTextContent(
				"First 3 results in 2 elements",
			),
		);
		expect(
			screen.getByText("Refine your search to see the rest."),
		).toBeInTheDocument();
	});

	it("Should keep searching without an error when the backend reports the search superseded", async () => {
		// Arrange

		vi.mocked(searchContent).mockResolvedValue(null);
		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);

		// Assert

		await waitFor(() => expect(searchContent).toHaveBeenCalled());
		expect(screen.getByRole("status")).toHaveTextContent("Searching…");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("Should search only the saved query's elements when it is chosen as the scope", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		await waitFor(() => expect(searchContent).toHaveBeenCalled());

		// Act

		await user.click(
			screen.getByLabelText("Search scope", { selector: "input" }),
		);
		await user.click(
			await screen.findByRole("option", { name: "Rust cards" }),
		);

		// Assert

		await waitFor(() =>
			expect(searchContent).toHaveBeenLastCalledWith({
				query: "synth",
				caseSensitive: false,
				scope: { type: "savedQuery", savedQueryId: RUST.id },
			}),
		);
	});

	it("Should open the query builder when new query is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.click(screen.getByRole("button", { name: "Edit query" }));

		// Assert

		expect(
			await screen.findByRole("dialog", { name: "Query" }),
		).toBeInTheDocument();
	});

	it("Should search the new saved query when one is saved and used in the query builder", async () => {
		// Arrange

		const created = {
			...RUST,
			id: "b6e2a1d5-7b9f-4d2f-8e66-1c8d2a6b3f21",
			name: "Plants",
			sort: { column: "modified", direction: "desc" } as const,
		};
		const stored: SavedQueryResponseDto[] = [];
		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);
		vi.mocked(listSavedQueries).mockImplementation(async () => [...stored]);
		vi.mocked(createSavedQuery).mockImplementation(async () => {
			stored.push(created);
			return created;
		});
		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.click(screen.getByRole("button", { name: "Edit query" }));
		const dialog = await screen.findByRole("dialog", { name: "Query" });
		await user.click(
			within(dialog).getByRole("button", {
				name: "Saved query actions",
			}),
		);
		await user.click(
			await screen.findByRole("menuitem", {
				name: "Save current query",
			}),
		);
		await user.type(
			await screen.findByPlaceholderText("Query name"),
			"Plants{Enter}",
		);
		await waitFor(() =>
			expect(
				within(dialog).getByRole("combobox", { name: "Saved query" }),
			).toHaveValue("Plants"),
		);

		// Act

		await user.click(
			within(dialog).getByRole("button", { name: "Use query" }),
		);

		// Assert

		await waitFor(() =>
			expect(
				screen.getByLabelText("Search scope", {
					selector: "input",
				}),
			).toHaveValue("Plants"),
		);
	});

	it("Should say what the results are sorted by when the scope sorts them", async () => {
		// Arrange

		vi.mocked(searchContent).mockResolvedValue({
			...RESPONSE,
			sort: { column: "lastReviewed", direction: "desc" },
		});
		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);

		// Assert

		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveTextContent(
				"3 results in 2 elements, by last reviewed",
			),
		);
	});

	it("Should start a new query at the most recently modified when the query builder is opened", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.click(screen.getByRole("button", { name: "Edit query" }));

		// Assert

		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith(
				expect.objectContaining({
					sort: { column: "modified", direction: "desc" },
				}),
			),
		);
	});

	it("Should search in the picked order when a query with only a sort is used", async () => {
		// Arrange

		vi.mocked(searchElements).mockResolvedValue([
			{
				type: "card",
				id: "card-1",
				name: "Plants",
				priority: { position: 1, total: 1, percentile: 0 },
				due: null,
				tags: [],
				...SEARCH_RESULT_DEFAULTS,
			},
		]);
		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		await user.click(screen.getByRole("button", { name: "Edit query" }));
		const dialog = await screen.findByRole("dialog", { name: /^Query/ });
		await user.click(
			await within(dialog).findByRole("button", { name: /^Name/ }),
		);

		// Act

		await user.click(
			within(dialog).getByRole("button", { name: "Use query" }),
		);

		// Assert

		await waitFor(() =>
			expect(searchContent).toHaveBeenLastCalledWith({
				query: "synth",
				caseSensitive: false,
				scope: {
					type: "custom",
					filters: [],
					sort: { column: "name", direction: "asc" },
				},
			}),
		);
		expect(
			screen.getByLabelText("Search scope", { selector: "input" }),
		).toHaveValue("Everything, by name");
	});

	it("Should hide and show every match when all are collapsed and expanded", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.type(
			screen.getByRole("textbox", { name: "Search in all elements" }),
			"synth",
		);
		await screen.findByText("Biology");

		// Act

		await user.click(screen.getByRole("button", { name: "Collapse all" }));
		const collapsed = screen.queryAllByText(/^synth$/i).length;
		await user.click(screen.getByRole("button", { name: "Expand all" }));
		const expanded = screen.queryAllByText(/^synth$/i).length;

		// Assert

		expect([collapsed, expanded]).toEqual([0, 3]);
	});
});
