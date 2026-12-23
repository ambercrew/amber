import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import SavedSearchSelector from "../../../components/SavedSearchSelector/SavedSearchSelector";
import {
	ElementFilter,
	TagsFilter,
} from "../../../api/savedSearches/dto/elementFilter";
import { SavedSearchResponseDto } from "../../../api/savedSearches/dto/savedSearchResponseDto";
import { SavedSearchFilterDto } from "../../../api/savedSearches/dto/savedSearchFilterDto";
import {
	createSavedSearch,
	deleteSavedSearch,
	duplicateSavedSearch,
	getSavedSearchFilters,
	listSavedSearches,
	renameSavedSearch,
	updateSavedSearchFilters,
} from "../../../api/savedSearches/api/savedSearchesApi";
import { renderWithProviders } from "../../test-utils/renderWithProviders";
import { SearchSortDto } from "../../../api/search/dto/searchSortDto";
import {
	DEFAULT_COLUMNS,
	SearchResultColumn,
} from "../../../components/SearchResultsTable/searchResultColumns";
import { DEFAULT_SEARCH_SORT } from "../../../utils/searchSort";

vi.mock(import("../../../api/savedSearches/api/savedSearchesApi"));

const TAGS_FILTER: TagsFilter = {
	id: "1",
	field: "tags",
	operator: "isAnyOf",
	tags: ["math"],
};

const SAVED_SEARCH: SavedSearchResponseDto = {
	id: "search-1",
	name: "Math cards",
	createdAt: "2026-01-01T00:00:00.000Z",
	modifiedAt: "2026-01-01T00:00:00.000Z",
	sort: null,
	columns: null,
};

const DUE_DESCENDING: SearchSortDto = { column: "due", direction: "desc" };

function filterDtos(filters: ElementFilter[]): SavedSearchFilterDto[] {
	return filters.map((filter, index) => ({ index, filter }));
}

interface RenderProps {
	filters?: ElementFilter[];
	sort?: SearchSortDto;
	columns?: SearchResultColumn[];
	loadedSavedSearchId?: string | null;
	savedSearches?: SavedSearchResponseDto[];
}

interface Callbacks {
	onFiltersChange: () => void;
	onSortChange: () => void;
	onColumnsChange: () => void;
	onLoadedSavedSearchIdChange: () => void;
	onSavedSearchesChange: () => void;
}

/** Holds the loaded filters as the Browser does; the other props stay fixed. */
function Harness({
	filters,
	sort,
	columns,
	loadedSavedSearchId,
	savedSearches,
	callbacks,
}: Required<RenderProps> & { callbacks: Callbacks }) {
	const [loadedFilters, setLoadedFilters] = useState<ElementFilter[] | null>(
		null,
	);
	return (
		<SavedSearchSelector
			filters={filters}
			sort={sort}
			columns={columns}
			loadedSavedSearchId={loadedSavedSearchId}
			loadedFilters={loadedFilters}
			onLoadedFiltersChange={setLoadedFilters}
			savedSearches={savedSearches}
			{...callbacks}
		/>
	);
}

function render({
	filters = [],
	sort = DEFAULT_SEARCH_SORT,
	columns = DEFAULT_COLUMNS,
	loadedSavedSearchId = null,
	savedSearches = [],
}: RenderProps = {}) {
	const callbacks = {
		onFiltersChange: vi.fn(),
		onSortChange: vi.fn(),
		onColumnsChange: vi.fn(),
		onLoadedSavedSearchIdChange: vi.fn(),
		onSavedSearchesChange: vi.fn(),
	};

	renderWithProviders(
		<Harness
			filters={filters}
			sort={sort}
			columns={columns}
			loadedSavedSearchId={loadedSavedSearchId}
			savedSearches={savedSearches}
			callbacks={callbacks}
		/>,
	);

	return callbacks;
}

function getPicker() {
	return screen.getByRole("combobox", { name: "Saved search" });
}

async function pick(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(getPicker());
	await user.click(await screen.findByRole("option", { name }));
}

async function clickMenuItem(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
) {
	await user.click(
		screen.getByRole("button", { name: /Saved search actions/ }),
	);
	await user.click(await screen.findByRole("menuitem", { name }));
}

async function clickRevert(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByRole("button", { name: /unsaved changes/ });
	await clickMenuItem(user, "Revert changes");
}

describe("SavedSearchSelector", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listSavedSearches).mockResolvedValue([]);
		vi.mocked(getSavedSearchFilters).mockResolvedValue([]);
		vi.mocked(createSavedSearch).mockResolvedValue(SAVED_SEARCH);
		vi.mocked(renameSavedSearch).mockResolvedValue(SAVED_SEARCH);
		vi.mocked(updateSavedSearchFilters).mockResolvedValue(undefined);
		vi.mocked(duplicateSavedSearch).mockResolvedValue({
			...SAVED_SEARCH,
			id: "search-2",
		});
		vi.mocked(deleteSavedSearch).mockResolvedValue(undefined);
	});

	it.each<[string, RenderProps, string]>([
		["nothing is filtered", {}, ""],
		[
			"there are filters but none is loaded",
			{ filters: [TAGS_FILTER] },
			"Unsaved search",
		],
		[
			"one is loaded",
			{
				loadedSavedSearchId: SAVED_SEARCH.id,
				savedSearches: [SAVED_SEARCH],
			},
			"Math cards",
		],
	])("Should show the current search when %s", (_, props, expected) => {
		// Arrange & Act

		render(props);

		// Assert

		expect(getPicker()).toHaveValue(expected);
	});

	it("Should reset the filters, sort and columns when a loaded saved search is cleared", async () => {
		// Arrange

		const user = userEvent.setup();
		const {
			onFiltersChange,
			onLoadedSavedSearchIdChange,
			onSortChange,
			onColumnsChange,
		} = render({
			filters: [TAGS_FILTER],
			sort: DUE_DESCENDING,
			columns: ["due"],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await user.click(screen.getByRole("button", { name: "Clear search" }));

		// Assert

		expect(onLoadedSavedSearchIdChange).toHaveBeenCalledWith(null);
		expect(onFiltersChange).toHaveBeenCalledWith([]);
		expect(onSortChange).toHaveBeenCalledWith(DEFAULT_SEARCH_SORT);
		expect(onColumnsChange).toHaveBeenCalledWith(DEFAULT_COLUMNS);
	});

	it("Should keep the sort and columns when filters without a saved search are cleared", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onFiltersChange, onSortChange, onColumnsChange } = render({
			filters: [TAGS_FILTER],
			sort: DUE_DESCENDING,
			columns: ["due"],
		});

		// Act

		await user.click(screen.getByRole("button", { name: "Clear search" }));

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([]);
		expect(onSortChange).not.toHaveBeenCalled();
		expect(onColumnsChange).not.toHaveBeenCalled();
	});

	it("Should clear the search when the clear button is reached with Tab and pressed", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onFiltersChange } = render({ filters: [TAGS_FILTER] });
		await user.click(getPicker());

		// Act

		await user.tab();
		await user.keyboard("{Enter}");

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([]);
	});

	it("Should list only the matching saved searches when a name is typed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			savedSearches: [
				SAVED_SEARCH,
				{ ...SAVED_SEARCH, id: "search-2", name: "Biology" },
			],
		});

		// Act

		await user.type(getPicker(), "bio");

		// Assert

		expect(
			screen.getAllByRole("option").map(option => option.textContent),
		).toEqual(["Biology"]);
	});

	it("Should load a recent query's filters without a saved search when it is picked", async () => {
		// Arrange

		window.localStorage.setItem(
			"study.recent-custom-queries",
			JSON.stringify([[TAGS_FILTER]]),
		);
		const user = userEvent.setup();
		const { onFiltersChange, onLoadedSavedSearchIdChange } = render({
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await user.click(getPicker());
		await user.click(
			await screen.findByRole("option", { name: /^Custom query/ }),
		);

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([TAGS_FILTER]);
		expect(onLoadedSavedSearchIdChange).toHaveBeenCalledWith(null);
	});

	it("Should mark unsaved changes when live filters differ from the loaded saved search's filters", async () => {
		// Arrange, Act

		render({
			filters: [TAGS_FILTER],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Assert

		expect(
			await screen.findByRole("button", { name: /unsaved changes/ }),
		).toBeInTheDocument();
	});

	it("Should not mark unsaved changes when live filters match the loaded saved search's filters", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);

		// Act

		render({
			filters: [TAGS_FILTER],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});
		await waitFor(() => expect(getSavedSearchFilters).toHaveBeenCalled());

		// Assert

		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
	});

	it("Should offer to revert in the menu when the loaded saved search has been edited", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(
			screen.getByRole("button", { name: /Saved search actions/ }),
		);

		// Assert

		expect(
			await screen.findByRole("menuitem", { name: "Revert changes" }),
		).toBeInTheDocument();
	});

	it("Should offer neither Save nor Revert when the loaded saved search is unedited", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);
		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});
		await waitFor(() => expect(getSavedSearchFilters).toHaveBeenCalled());

		// Act

		await user.click(
			screen.getByRole("button", { name: /Saved search actions/ }),
		);
		await screen.findByRole("menuitem", { name: "Save as new search" });

		// Assert

		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Revert changes" }),
		).not.toBeInTheDocument();
	});

	it("Should call onFiltersChange with the loaded filters when Revert is clicked", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);
		const user = userEvent.setup();
		const { onFiltersChange } = render({
			filters: [],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await clickRevert(user);

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([TAGS_FILTER]);
	});

	it("Should update the saved search's filters directly when Save is clicked on an edited loaded search", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await screen.findByRole("button", { name: /unsaved changes/ });
		await clickMenuItem(user, "Save changes");

		// Assert

		await waitFor(() =>
			expect(updateSavedSearchFilters).toHaveBeenCalledWith(
				SAVED_SEARCH.id,
				{
					filters: filterDtos([TAGS_FILTER]),
					sort: DEFAULT_SEARCH_SORT,
					columns: DEFAULT_COLUMNS,
				},
			),
		);
	});

	it("Should create a new saved search when Save is clicked and confirmed with no loaded search", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onLoadedSavedSearchIdChange } = render({
			filters: [TAGS_FILTER],
		});

		// Act

		await clickMenuItem(user, "Save current search");
		const dialog = await screen.findByRole("dialog");
		await user.type(within(dialog).getByRole("textbox"), "New search");
		await user.click(within(dialog).getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() =>
			expect(createSavedSearch).toHaveBeenCalledWith({
				name: "New search",
				filters: filterDtos([TAGS_FILTER]),
				sort: DEFAULT_SEARCH_SORT,
				columns: DEFAULT_COLUMNS,
			}),
		);
		expect(onLoadedSavedSearchIdChange).toHaveBeenCalledWith(
			SAVED_SEARCH.id,
		);
	});

	it("Should load the selected saved search's filters when it is picked", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);
		const user = userEvent.setup();
		const { onLoadedSavedSearchIdChange, onFiltersChange } = render({
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await pick(user, SAVED_SEARCH.name);

		// Assert

		await waitFor(() =>
			expect(onLoadedSavedSearchIdChange).toHaveBeenCalledWith(
				SAVED_SEARCH.id,
			),
		);
		expect(onFiltersChange).toHaveBeenCalledWith([TAGS_FILTER]);
	});

	it("Should rename the saved search when the rename modal is confirmed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await clickMenuItem(user, "Rename");
		const dialog = await screen.findByRole("dialog");
		const input = within(dialog).getByRole("textbox");
		await user.clear(input);
		await user.type(input, "Renamed search");
		await user.click(
			within(dialog).getByRole("button", { name: "Rename" }),
		);

		// Assert

		await waitFor(() =>
			expect(renameSavedSearch).toHaveBeenCalledWith(SAVED_SEARCH.id, {
				name: "Renamed search",
			}),
		);
	});

	it("Should duplicate the saved search when Duplicate is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await clickMenuItem(user, "Duplicate");

		// Assert

		await waitFor(() =>
			expect(duplicateSavedSearch).toHaveBeenCalledWith(SAVED_SEARCH.id),
		);
	});

	it("Should not offer Duplicate when the loaded saved search has unsaved changes", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(
			screen.getByRole("button", { name: /Saved search actions/ }),
		);

		// Assert

		expect(
			await screen.findByRole("menuitem", { name: "Rename" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Duplicate" }),
		).not.toBeInTheDocument();
	});

	it("Should show the loaded search's full name in a tooltip when the picker is hovered", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await user.hover(getPicker());

		// Assert

		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			SAVED_SEARCH.name,
		);
	});

	it("Should clear the loaded saved search id when the currently loaded search is deleted", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onLoadedSavedSearchIdChange } = render({
			savedSearches: [SAVED_SEARCH],
			loadedSavedSearchId: SAVED_SEARCH.id,
		});

		// Act

		await clickMenuItem(user, "Delete");
		const dialog = await screen.findByRole("dialog");
		await user.click(
			within(dialog).getByRole("button", { name: "Delete" }),
		);

		// Assert

		await waitFor(() =>
			expect(deleteSavedSearch).toHaveBeenCalledWith(SAVED_SEARCH.id),
		);
		expect(onLoadedSavedSearchIdChange).toHaveBeenCalledWith(null);
	});

	it("Should mark unsaved changes when the sort differs from the loaded saved search's sort", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue([]);

		// Act

		render({
			sort: DUE_DESCENDING,
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Assert

		expect(
			await screen.findByRole("button", { name: /unsaved changes/ }),
		).toBeInTheDocument();
	});

	it("Should not mark unsaved changes when the sort matches the loaded saved search's sort", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue([]);

		// Act

		render({
			sort: DUE_DESCENDING,
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [{ ...SAVED_SEARCH, sort: DUE_DESCENDING }],
		});

		// Assert

		await waitFor(() => expect(getSavedSearchFilters).toHaveBeenCalled());
		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
	});

	it("Should apply the saved search's sort when it is picked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSortChange } = render({
			savedSearches: [{ ...SAVED_SEARCH, sort: DUE_DESCENDING }],
		});

		// Act

		await pick(user, SAVED_SEARCH.name);

		// Assert

		await waitFor(() =>
			expect(onSortChange).toHaveBeenCalledWith(DUE_DESCENDING),
		);
	});

	it("Should apply the default sort when a search saved before sorting existed is selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSortChange } = render({
			sort: DUE_DESCENDING,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await pick(user, SAVED_SEARCH.name);

		// Assert

		await waitFor(() =>
			expect(onSortChange).toHaveBeenCalledWith(DEFAULT_SEARCH_SORT),
		);
	});

	it("Should restore the saved search's sort when Revert is clicked", async () => {
		// Arrange

		vi.mocked(getSavedSearchFilters).mockResolvedValue([]);
		const user = userEvent.setup();
		const { onSortChange } = render({
			sort: DUE_DESCENDING,
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [SAVED_SEARCH],
		});

		// Act

		await clickRevert(user);

		// Assert

		expect(onSortChange).toHaveBeenCalledWith(DEFAULT_SEARCH_SORT);
	});

	it("Should save the new columns when they differ from the loaded saved search's", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			columns: ["status"],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [{ ...SAVED_SEARCH, columns: ["due"] }],
		});
		expect(
			await screen.findByRole("button", { name: /unsaved changes/ }),
		).toBeInTheDocument();

		// Act

		await clickMenuItem(user, "Save changes");

		// Assert

		expect(updateSavedSearchFilters).toHaveBeenCalledWith(
			SAVED_SEARCH.id,
			expect.objectContaining({ columns: ["status"] }),
		);
	});

	it("Should not mark unsaved changes when the same columns were picked in another order", async () => {
		// Arrange, Act

		render({
			columns: ["due", "status"],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [{ ...SAVED_SEARCH, columns: ["status", "due"] }],
		});
		await waitFor(() => expect(getSavedSearchFilters).toHaveBeenCalled());

		// Assert

		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
	});

	it("Should restore the saved search's columns when Revert is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onColumnsChange } = render({
			columns: ["status"],
			loadedSavedSearchId: SAVED_SEARCH.id,
			savedSearches: [{ ...SAVED_SEARCH, columns: ["due"] }],
		});

		// Act

		await clickRevert(user);

		// Assert

		expect(onColumnsChange).toHaveBeenCalledWith(["due"]);
	});
});
