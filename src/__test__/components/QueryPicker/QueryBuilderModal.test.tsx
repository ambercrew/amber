import { SEARCH_RESULT_DEFAULTS } from "../../test-utils/searchResultDefaults";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QueryBuilderModal from "../../../components/QueryPicker/QueryBuilderModal";
import {
	createSavedQuery,
	getSavedQueryFilters,
	listSavedQueries,
	updateSavedQueryFilters,
} from "../../../api/savedQueries/api/savedQueriesApi";
import { listStudyProfiles } from "../../../api/study/api/studyProfileApi";
import { listBibliographicalSources } from "../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { searchElements } from "../../../api/search/api/searchApi";
import {
	ElementFilter,
	TagsFilter,
} from "../../../api/savedQueries/dto/elementFilter";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../api/savedQueries/api/savedQueriesApi"));
vi.mock(import("../../../api/study/api/studyProfileApi"));
vi.mock(import("../../../api/search/api/searchApi"));
vi.mock(
	import("../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);

const SAVED_QUERY_ID = "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10";

const TAGS_FILTER: TagsFilter = {
	id: "filter-1",
	field: "tags",
	operator: "isAnyOf",
	tags: ["math"],
};

const SAVED_QUERY: SavedQueryResponseDto = {
	id: SAVED_QUERY_ID,
	createdAt: "2026-01-01T00:00:00Z",
	modifiedAt: "2026-01-01T00:00:00Z",
	name: "Rust",
	sort: null,
	columns: null,
};

function render(
	initialFilters: ElementFilter[] = [],
	initialSavedQueryId: string | null = null,
) {
	const onClose = vi.fn();
	const onUse = vi.fn();

	renderWithProviders(
		<QueryBuilderModal
			opened
			initialFilters={initialFilters}
			initialSavedQueryId={initialSavedQueryId}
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
		vi.mocked(createSavedQuery).mockResolvedValue(SAVED_QUERY);
		vi.mocked(listSavedQueries).mockResolvedValue([SAVED_QUERY]);
		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);
	});

	it("Should use the new saved query when one is saved and then used", async () => {
		// Arrange

		vi.mocked(listSavedQueries).mockResolvedValue([]);
		const user = userEvent.setup();
		const filter = TAGS_FILTER;
		const { onUse, onClose } = render([filter]);
		vi.mocked(getSavedQueryFilters).mockResolvedValue([
			{ index: 0, filter },
		]);
		await user.click(
			await screen.findByRole("button", { name: "Saved query actions" }),
		);
		await user.click(
			await screen.findByRole("menuitem", {
				name: "Save current query",
			}),
		);
		vi.mocked(listSavedQueries).mockResolvedValue([SAVED_QUERY]);
		await user.type(
			await screen.findByPlaceholderText("Query name"),
			"  Rust  {Enter}",
		);
		await waitFor(() =>
			expect(
				screen.getByRole("combobox", { name: "Saved query" }),
			).toHaveValue("Rust"),
		);

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(createSavedQuery).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "Rust",
				filters: [{ index: 0, filter }],
			}),
		);
		expect(onUse).toHaveBeenCalledWith(
			{
				type: "savedQuery",
				savedQueryId: SAVED_QUERY_ID,
			},
			null,
		);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("Should save over the loaded saved query when its edited query is saved", async () => {
		// Arrange

		const filter = TAGS_FILTER;
		vi.mocked(getSavedQueryFilters).mockResolvedValue([
			{ index: 0, filter },
		]);
		const user = userEvent.setup();
		render([], SAVED_QUERY_ID);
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
			expect(updateSavedQueryFilters).toHaveBeenCalledWith(
				SAVED_QUERY_ID,
				expect.objectContaining({ filters: [] }),
			),
		);
	});

	it("Should use the loaded saved query when it is used before the saved queries load", async () => {
		// Arrange

		vi.mocked(listSavedQueries).mockReturnValue(new Promise(() => {}));
		const user = userEvent.setup();
		const { onUse } = render([], SAVED_QUERY_ID);

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(onUse).toHaveBeenCalledWith(
			{
				type: "savedQuery",
				savedQueryId: SAVED_QUERY_ID,
			},
			null,
		);
	});

	it("Should use a custom query when the loaded saved query was edited", async () => {
		// Arrange

		const filter = TAGS_FILTER;
		const user = userEvent.setup();
		const { onUse } = render([filter], SAVED_QUERY_ID);
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(onUse).toHaveBeenCalledWith(
			{
				type: "custom",
				filters: [filter],
			},
			expect.anything(),
		);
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
		const filter = TAGS_FILTER;
		const { onUse, onClose } = render([filter]);

		// Act

		await user.click(
			await screen.findByRole("button", { name: "Use query" }),
		);

		// Assert

		expect(onUse).toHaveBeenCalledWith(
			{
				type: "custom",
				filters: [filter],
			},
			expect.anything(),
		);
		expect(createSavedQuery).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("Should remember the query as a recent one when use query is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const filter = TAGS_FILTER;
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
		).toEqual([{ type: "custom", filters: [filter] }]);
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

	it("Should go back to the default sort when a recent query without one is picked", async () => {
		// Arrange

		window.localStorage.setItem(
			"study.recent-custom-queries",
			JSON.stringify([{ type: "custom", filters: [TAGS_FILTER] }]),
		);
		const onUse = vi.fn();
		const user = userEvent.setup();
		renderWithProviders(
			<QueryBuilderModal
				opened
				initialFilters={[]}
				initialSort={{ column: "due", direction: "asc" }}
				defaultSort={{ column: "modified", direction: "desc" }}
				onClose={vi.fn()}
				onUse={onUse}
			/>,
		);
		await user.click(
			await screen.findByRole("combobox", { name: "Saved query" }),
		);
		await user.click(await screen.findByRole("option", { name: /math/ }));

		// Act

		await user.click(screen.getByRole("button", { name: "Use query" }));

		// Assert

		expect(onUse).toHaveBeenCalledWith(
			{
				type: "custom",
				filters: [TAGS_FILTER],
			},
			expect.anything(),
		);
	});
});
