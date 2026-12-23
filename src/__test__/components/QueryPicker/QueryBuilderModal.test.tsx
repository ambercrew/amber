import { SEARCH_RESULT_DEFAULTS } from "../../test-utils/searchResultDefaults";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QueryBuilderModal from "../../../components/QueryPicker/QueryBuilderModal";
import {
	createSavedSearch,
	getSavedSearchFilters,
	listSavedSearches,
	updateSavedSearchFilters,
} from "../../../api/savedSearches/api/savedSearchesApi";
import { listStudyProfiles } from "../../../api/study/api/studyProfileApi";
import { listBibliographicalSources } from "../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { searchElements } from "../../../api/search/api/searchApi";
import { ElementFilter } from "../../../api/savedSearches/dto/elementFilter";
import { SavedSearchResponseDto } from "../../../api/savedSearches/dto/savedSearchResponseDto";
import { createDefaultFilter } from "../../../components/ElementFilters/utils/createDefaultFilter";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../api/savedSearches/api/savedSearchesApi"));
vi.mock(import("../../../api/study/api/studyProfileApi"));
vi.mock(import("../../../api/search/api/searchApi"));
vi.mock(
	import("../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);

const SAVED_SEARCH_ID = "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10";

const SAVED_SEARCH: SavedSearchResponseDto = {
	id: SAVED_SEARCH_ID,
	createdAt: "2026-01-01T00:00:00Z",
	modifiedAt: "2026-01-01T00:00:00Z",
	name: "Rust",
	sort: null,
	columns: null,
};

function render(
	initialFilters: ElementFilter[] = [],
	initialSavedSearchId: string | null = null,
) {
	const onClose = vi.fn();
	const onUse = vi.fn();

	renderWithProviders(
		<QueryBuilderModal
			opened
			initialFilters={initialFilters}
			initialSavedSearchId={initialSavedSearchId}
			onClose={onClose}
			onUse={onUse}
		/>,
	);

	return { onClose, onUse };
}

describe("QueryBuilderModal", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listStudyProfiles).mockResolvedValue([]);
		vi.mocked(listBibliographicalSources).mockResolvedValue([]);
		vi.mocked(searchElements).mockResolvedValue([]);
		vi.mocked(createSavedSearch).mockResolvedValue(SAVED_SEARCH);
		vi.mocked(listSavedSearches).mockResolvedValue([SAVED_SEARCH]);
		vi.mocked(getSavedSearchFilters).mockResolvedValue([]);
	});

	it("Should use the new saved search when one is saved and then used", async () => {
		// Arrange

		vi.mocked(listSavedSearches).mockResolvedValue([]);
		const user = userEvent.setup();
		const filter = createDefaultFilter("tags");
		const { onUse, onClose } = render([filter]);
		vi.mocked(getSavedSearchFilters).mockResolvedValue([
			{ index: 0, filter },
		]);
		await user.click(
			await screen.findByRole("button", { name: "Saved search actions" }),
		);
		await user.click(
			await screen.findByRole("menuitem", {
				name: "Save current search",
			}),
		);
		vi.mocked(listSavedSearches).mockResolvedValue([SAVED_SEARCH]);
		await user.type(
			await screen.findByPlaceholderText("Search name"),
			"  Rust  {Enter}",
		);
		await waitFor(() =>
			expect(
				screen.getByRole("combobox", { name: "Saved search" }),
			).toHaveValue("Rust"),
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(createSavedSearch).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "Rust",
				filters: [{ index: 0, filter }],
			}),
		);
		expect(onUse).toHaveBeenCalledWith({
			type: "savedSearch",
			savedSearchId: SAVED_SEARCH_ID,
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("Should save over the loaded saved search when its edited query is saved", async () => {
		// Arrange

		const filter = createDefaultFilter("tags");
		vi.mocked(getSavedSearchFilters).mockResolvedValue([
			{ index: 0, filter },
		]);
		const user = userEvent.setup();
		render([], SAVED_SEARCH_ID);
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(
			screen.getByRole("button", { name: /unsaved changes/ }),
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Save changes" }),
		);

		// Assert

		await waitFor(() =>
			expect(updateSavedSearchFilters).toHaveBeenCalledWith(
				SAVED_SEARCH_ID,
				expect.objectContaining({ filters: [] }),
			),
		);
	});

	it("Should use the loaded saved search when it is used before the saved searches load", async () => {
		// Arrange

		vi.mocked(listSavedSearches).mockReturnValue(new Promise(() => {}));
		const user = userEvent.setup();
		const { onUse } = render([], SAVED_SEARCH_ID);

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(onUse).toHaveBeenCalledWith({
			type: "savedSearch",
			savedSearchId: SAVED_SEARCH_ID,
		});
	});

	it("Should use a custom query when the loaded saved search was edited", async () => {
		// Arrange

		const filter = createDefaultFilter("tags");
		const user = userEvent.setup();
		const { onUse } = render([filter], SAVED_SEARCH_ID);
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(onUse).toHaveBeenCalledWith({
			type: "custom",
			filters: [filter],
		});
	});

	it("Should preview the elements matching the filters when opened", async () => {
		// Arrange

		vi.mocked(searchElements).mockResolvedValue([
			{
				type: "card",
				id: "c1d2e3f4-0000-4000-8000-000000000001",
				name: "Rust ownership",
				priority: { position: 1, total: 1, percentile: 0 },
				due: null,
				tags: [],
				...SEARCH_RESULT_DEFAULTS,
			},
		]);

		// Act

		render();

		// Assert

		expect(await screen.findByText("Rust ownership")).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent("1 result");
		expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
	});

	it("Should use the filters without saving when use query is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const filter = createDefaultFilter("tags");
		const { onUse, onClose } = render([filter]);

		// Act

		await user.click(
			await screen.findByRole("button", { name: "Use query" }),
		);

		// Assert

		expect(onUse).toHaveBeenCalledWith({
			type: "custom",
			filters: [filter],
		});
		expect(createSavedSearch).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("Should remember the query as a recent one when use query is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const filter = createDefaultFilter("tags");
		render([filter]);

		// Act

		await user.click(
			await screen.findByRole("button", { name: "Use query" }),
		);

		// Assert

		expect(
			JSON.parse(
				window.localStorage.getItem("study.recent-custom-queries") ??
					"[]",
			),
		).toEqual([[filter]]);
	});

	it("Should show the columns picked in the Browser when it lists results", async () => {
		// Arrange

		window.localStorage.setItem(
			"browser.search",
			JSON.stringify({ columns: ["lapses", "studyProfile"] }),
		);
		vi.mocked(searchElements).mockResolvedValue([
			{
				type: "card",
				id: "card-1",
				name: "Card one",
				priority: { position: 1, total: 1, percentile: 0 },
				due: null,
				tags: [],
				...SEARCH_RESULT_DEFAULTS,
			},
		]);

		// Act

		render();
		await screen.findByText("Card one");

		// Assert

		expect(
			screen
				.getAllByRole("columnheader")
				.map(header => header.textContent),
		).toEqual(["Name", "Lapses", "Study profile"]);
		expect(searchElements).toHaveBeenCalledWith(
			expect.objectContaining({ includeStudyProfile: true }),
		);
	});
});
