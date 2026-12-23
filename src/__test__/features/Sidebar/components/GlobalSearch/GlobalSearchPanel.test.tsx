import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	createSavedSearch,
	getSavedSearchFilters,
	listSavedSearches,
} from "../../../../../api/savedSearches/api/savedSearchesApi";
import { listBibliographicalSources } from "../../../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { listStudyProfiles } from "../../../../../api/study/api/studyProfileApi";
import { SavedSearchResponseDto } from "../../../../../api/savedSearches/dto/savedSearchResponseDto";
import { searchContent } from "../../../../../api/search/api/searchApi";
import { SearchContentResponseDto } from "../../../../../api/search/dto/searchContentResponseDto";
import GlobalSearchPanel from "../../../../../features/Sidebar/components/GlobalSearch/GlobalSearchPanel";
import { setupStore } from "../../../../../stores/store";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../api/search/api/searchApi"));
vi.mock(import("../../../../../api/savedSearches/api/savedSearchesApi"));
vi.mock(import("../../../../../api/study/api/studyProfileApi"));
vi.mock(
	import("../../../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);

const RUST: SavedSearchResponseDto = {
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
};

describe("GlobalSearchPanel", () => {
	beforeEach(() => {
		vi.mocked(searchContent).mockResolvedValue(RESPONSE);
		vi.mocked(listSavedSearches).mockResolvedValue([RUST]);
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

	it("Should search only the saved search's elements when it is chosen as the scope", async () => {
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
				scope: { type: "savedSearch", savedSearchId: RUST.id },
			}),
		);
	});

	it("Should open the query builder when new query is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);

		// Act

		await user.click(screen.getByRole("button", { name: "Set filters" }));

		// Assert

		expect(
			await screen.findByRole("dialog", { name: "Query" }),
		).toBeInTheDocument();
	});

	it("Should search the new saved search when one is saved and used in the query builder", async () => {
		// Arrange

		const created = {
			...RUST,
			id: "b6e2a1d5-7b9f-4d2f-8e66-1c8d2a6b3f21",
			name: "Plants",
		};
		const stored: SavedSearchResponseDto[] = [];
		vi.mocked(getSavedSearchFilters).mockResolvedValue([]);
		vi.mocked(listSavedSearches).mockImplementation(async () => [
			...stored,
		]);
		vi.mocked(createSavedSearch).mockImplementation(async () => {
			stored.push(created);
			return created;
		});
		const user = userEvent.setup();
		renderWithProviders(<GlobalSearchPanel />);
		await user.click(screen.getByRole("button", { name: "Set filters" }));
		const dialog = await screen.findByRole("dialog", { name: "Query" });
		await user.click(
			within(dialog).getByRole("button", {
				name: "Saved search actions",
			}),
		);
		await user.click(
			await screen.findByRole("menuitem", {
				name: "Save current search",
			}),
		);
		await user.type(
			await screen.findByPlaceholderText("Search name"),
			"Plants{Enter}",
		);
		await waitFor(() =>
			expect(
				within(dialog).getByRole("combobox", { name: "Saved search" }),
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
});
