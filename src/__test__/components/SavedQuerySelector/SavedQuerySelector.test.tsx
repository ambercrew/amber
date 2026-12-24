import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import SavedQuerySelector from "../../../components/SavedQuerySelector/SavedQuerySelector";
import {
	ElementFilter,
	TagsFilter,
} from "../../../api/savedQueries/dto/elementFilter";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import { SavedQueryFilterDto } from "../../../api/savedQueries/dto/savedQueryFilterDto";
import {
	createSavedQuery,
	deleteSavedQuery,
	duplicateSavedQuery,
	getSavedQueryFilters,
	listSavedQueries,
	renameSavedQuery,
	updateSavedQueryFilters,
} from "../../../api/savedQueries/api/savedQueriesApi";
import { renderWithProviders } from "../../test-utils/renderWithProviders";
import { SearchSortDto } from "../../../api/search/dto/searchSortDto";
import {
	DEFAULT_COLUMNS,
	SearchResultColumn,
} from "../../../components/SearchResultsTable/searchResultColumns";
import { DEFAULT_SEARCH_SORT } from "../../../utils/searchSort";

vi.mock(import("../../../api/savedQueries/api/savedQueriesApi"));

const TAGS_FILTER: TagsFilter = {
	id: "1",
	field: "tags",
	operator: "isAnyOf",
	tags: ["math"],
};

const SAVED_QUERY: SavedQueryResponseDto = {
	id: "query-1",
	name: "Math cards",
	createdAt: "2026-01-01T00:00:00.000Z",
	modifiedAt: "2026-01-01T00:00:00.000Z",
	sort: null,
	columns: null,
};

const DUE_DESCENDING: SearchSortDto = { column: "due", direction: "desc" };

function filterDtos(filters: ElementFilter[]): SavedQueryFilterDto[] {
	return filters.map((filter, index) => ({ index, filter }));
}

interface RenderProps {
	filters?: ElementFilter[];
	sort?: SearchSortDto;
	columns?: SearchResultColumn[];
	loadedSavedQueryId?: string | null;
	savedQueries?: SavedQueryResponseDto[];
}

interface Callbacks {
	onFiltersChange: () => void;
	onSortChange: () => void;
	onColumnsChange: () => void;
	onLoadedSavedQueryIdChange: () => void;
	onSavedQueriesChange: () => void;
}

/** Holds the loaded filters as the Browser does; the other props stay fixed. */
function Harness({
	filters,
	sort,
	columns,
	loadedSavedQueryId,
	savedQueries,
	callbacks,
}: Required<RenderProps> & { callbacks: Callbacks }) {
	const [loadedFilters, setLoadedFilters] = useState<ElementFilter[] | null>(
		null,
	);
	return (
		<SavedQuerySelector
			filters={filters}
			sort={sort}
			columns={columns}
			loadedSavedQueryId={loadedSavedQueryId}
			loadedFilters={loadedFilters}
			onLoadedFiltersChange={setLoadedFilters}
			savedQueries={savedQueries}
			{...callbacks}
		/>
	);
}

function render({
	filters = [],
	sort = DEFAULT_SEARCH_SORT,
	columns = DEFAULT_COLUMNS,
	loadedSavedQueryId = null,
	savedQueries = [],
}: RenderProps = {}) {
	const callbacks = {
		onFiltersChange: vi.fn(),
		onSortChange: vi.fn(),
		onColumnsChange: vi.fn(),
		onLoadedSavedQueryIdChange: vi.fn(),
		onSavedQueriesChange: vi.fn(),
	};

	renderWithProviders(
		<Harness
			filters={filters}
			sort={sort}
			columns={columns}
			loadedSavedQueryId={loadedSavedQueryId}
			savedQueries={savedQueries}
			callbacks={callbacks}
		/>,
	);

	return callbacks;
}

function getPicker() {
	return screen.getByRole("combobox", { name: "Saved query" });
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
		screen.getByRole("button", { name: /Saved query actions/ }),
	);
	await user.click(await screen.findByRole("menuitem", { name }));
}

async function clickRevert(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByRole("button", { name: /unsaved changes/ });
	await clickMenuItem(user, "Revert changes");
}

describe("SavedQuerySelector", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listSavedQueries).mockResolvedValue([]);
		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);
		vi.mocked(createSavedQuery).mockResolvedValue(SAVED_QUERY);
		vi.mocked(renameSavedQuery).mockResolvedValue(SAVED_QUERY);
		vi.mocked(updateSavedQueryFilters).mockResolvedValue(undefined);
		vi.mocked(duplicateSavedQuery).mockResolvedValue({
			...SAVED_QUERY,
			id: "query-2",
		});
		vi.mocked(deleteSavedQuery).mockResolvedValue(undefined);
	});

	it.each<[string, RenderProps, string]>([
		["nothing is filtered", {}, ""],
		[
			"there are filters but none is loaded",
			{ filters: [TAGS_FILTER] },
			"Unsaved query",
		],
		[
			"one is loaded",
			{
				loadedSavedQueryId: SAVED_QUERY.id,
				savedQueries: [SAVED_QUERY],
			},
			"Math cards",
		],
	])("Should show the current query when %s", (_, props, expected) => {
		// Arrange & Act

		render(props);

		// Assert

		expect(getPicker()).toHaveValue(expected);
	});

	it("Should reset the filters, sort and columns when a loaded saved query is cleared", async () => {
		// Arrange

		const user = userEvent.setup();
		const {
			onFiltersChange,
			onLoadedSavedQueryIdChange,
			onSortChange,
			onColumnsChange,
		} = render({
			filters: [TAGS_FILTER],
			sort: DUE_DESCENDING,
			columns: ["due"],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await user.click(screen.getByRole("button", { name: "Clear query" }));

		// Assert

		expect(onLoadedSavedQueryIdChange).toHaveBeenCalledWith(null);
		expect(onFiltersChange).toHaveBeenCalledWith([]);
		expect(onSortChange).toHaveBeenCalledWith(DEFAULT_SEARCH_SORT);
		expect(onColumnsChange).toHaveBeenCalledWith(DEFAULT_COLUMNS);
	});

	it("Should keep the sort and columns when filters without a saved query are cleared", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onFiltersChange, onSortChange, onColumnsChange } = render({
			filters: [TAGS_FILTER],
			sort: DUE_DESCENDING,
			columns: ["due"],
		});

		// Act

		await user.click(screen.getByRole("button", { name: "Clear query" }));

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([]);
		expect(onSortChange).not.toHaveBeenCalled();
		expect(onColumnsChange).not.toHaveBeenCalled();
	});

	it("Should clear the query when the clear button is reached with Tab and pressed", async () => {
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

	it("Should list only the matching saved queries when a name is typed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			savedQueries: [
				SAVED_QUERY,
				{ ...SAVED_QUERY, id: "query-2", name: "Biology" },
			],
		});

		// Act

		await user.type(getPicker(), "bio");

		// Assert

		expect(
			screen.getAllByRole("option").map(option => option.textContent),
		).toEqual(["Biology"]);
	});

	it("Should load a recent query's filters without a saved query when it is picked", async () => {
		// Arrange

		window.localStorage.setItem(
			"study.recent-custom-queries",
			JSON.stringify([[TAGS_FILTER]]),
		);
		const user = userEvent.setup();
		const { onFiltersChange, onLoadedSavedQueryIdChange } = render({
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await user.click(getPicker());
		await user.click(
			await screen.findByRole("option", { name: /^Custom query/ }),
		);

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([TAGS_FILTER]);
		expect(onLoadedSavedQueryIdChange).toHaveBeenCalledWith(null);
	});

	it("Should mark unsaved changes when live filters differ from the loaded saved query's filters", async () => {
		// Arrange, Act

		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Assert

		expect(
			await screen.findByRole("button", { name: /unsaved changes/ }),
		).toBeInTheDocument();
	});

	it("Should not mark unsaved changes when live filters match the loaded saved query's filters", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);

		// Act

		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});
		await waitFor(() => expect(getSavedQueryFilters).toHaveBeenCalled());

		// Assert

		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
	});

	it("Should offer to revert in the menu when the loaded saved query has been edited", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(
			screen.getByRole("button", { name: /Saved query actions/ }),
		);

		// Assert

		expect(
			await screen.findByRole("menuitem", { name: "Revert changes" }),
		).toBeInTheDocument();
	});

	it("Should offer neither Save nor Revert when the loaded saved query is unedited", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);
		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});
		await waitFor(() => expect(getSavedQueryFilters).toHaveBeenCalled());

		// Act

		await user.click(
			screen.getByRole("button", { name: /Saved query actions/ }),
		);
		await screen.findByRole("menuitem", { name: "Save as new query" });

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

		vi.mocked(getSavedQueryFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);
		const user = userEvent.setup();
		const { onFiltersChange } = render({
			filters: [],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await clickRevert(user);

		// Assert

		expect(onFiltersChange).toHaveBeenCalledWith([TAGS_FILTER]);
	});

	it("Should update the saved query's filters directly when Save is clicked on an edited loaded query", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await screen.findByRole("button", { name: /unsaved changes/ });
		await clickMenuItem(user, "Save changes");

		// Assert

		await waitFor(() =>
			expect(updateSavedQueryFilters).toHaveBeenCalledWith(
				SAVED_QUERY.id,
				{
					filters: filterDtos([TAGS_FILTER]),
					sort: DEFAULT_SEARCH_SORT,
					columns: DEFAULT_COLUMNS,
				},
			),
		);
	});

	it("Should create a new saved query when Save is clicked and confirmed with no loaded query", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onLoadedSavedQueryIdChange } = render({
			filters: [TAGS_FILTER],
		});

		// Act

		await clickMenuItem(user, "Save current query");
		const dialog = await screen.findByRole("dialog");
		await user.type(within(dialog).getByRole("textbox"), "New query");
		await user.click(within(dialog).getByRole("button", { name: "Save" }));

		// Assert

		await waitFor(() =>
			expect(createSavedQuery).toHaveBeenCalledWith({
				name: "New query",
				filters: filterDtos([TAGS_FILTER]),
				sort: DEFAULT_SEARCH_SORT,
				columns: DEFAULT_COLUMNS,
			}),
		);
		expect(onLoadedSavedQueryIdChange).toHaveBeenCalledWith(SAVED_QUERY.id);
	});

	it("Should load the selected saved query's filters when it is picked", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue(
			filterDtos([TAGS_FILTER]),
		);
		const user = userEvent.setup();
		const { onLoadedSavedQueryIdChange, onFiltersChange } = render({
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await pick(user, SAVED_QUERY.name);

		// Assert

		await waitFor(() =>
			expect(onLoadedSavedQueryIdChange).toHaveBeenCalledWith(
				SAVED_QUERY.id,
			),
		);
		expect(onFiltersChange).toHaveBeenCalledWith([TAGS_FILTER]);
	});

	it("Should rename the saved query when the rename modal is confirmed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await clickMenuItem(user, "Rename");
		const dialog = await screen.findByRole("dialog");
		const input = within(dialog).getByRole("textbox");
		await user.clear(input);
		await user.type(input, "Renamed query");
		await user.click(
			within(dialog).getByRole("button", { name: "Rename" }),
		);

		// Assert

		await waitFor(() =>
			expect(renameSavedQuery).toHaveBeenCalledWith(SAVED_QUERY.id, {
				name: "Renamed query",
			}),
		);
	});

	it("Should duplicate the saved query when Duplicate is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await clickMenuItem(user, "Duplicate");

		// Assert

		await waitFor(() =>
			expect(duplicateSavedQuery).toHaveBeenCalledWith(SAVED_QUERY.id),
		);
	});

	it("Should not offer Duplicate when the loaded saved query has unsaved changes", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});
		await screen.findByRole("button", { name: /unsaved changes/ });

		// Act

		await user.click(
			screen.getByRole("button", { name: /Saved query actions/ }),
		);

		// Assert

		expect(
			await screen.findByRole("menuitem", { name: "Rename" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Duplicate" }),
		).not.toBeInTheDocument();
	});

	it("Should show the loaded query's full name in a tooltip when the picker is hovered", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await user.hover(getPicker());

		// Assert

		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			SAVED_QUERY.name,
		);
	});

	it("Should clear the loaded saved query id when the currently loaded query is deleted", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onLoadedSavedQueryIdChange } = render({
			savedQueries: [SAVED_QUERY],
			loadedSavedQueryId: SAVED_QUERY.id,
		});

		// Act

		await clickMenuItem(user, "Delete");
		const dialog = await screen.findByRole("dialog");
		await user.click(
			within(dialog).getByRole("button", { name: "Delete" }),
		);

		// Assert

		await waitFor(() =>
			expect(deleteSavedQuery).toHaveBeenCalledWith(SAVED_QUERY.id),
		);
		expect(onLoadedSavedQueryIdChange).toHaveBeenCalledWith(null);
	});

	it("Should mark unsaved changes when the sort differs from the loaded saved query's sort", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);

		// Act

		render({
			sort: DUE_DESCENDING,
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Assert

		expect(
			await screen.findByRole("button", { name: /unsaved changes/ }),
		).toBeInTheDocument();
	});

	it("Should not mark unsaved changes when the sort matches the loaded saved query's sort", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);

		// Act

		render({
			sort: DUE_DESCENDING,
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [{ ...SAVED_QUERY, sort: DUE_DESCENDING }],
		});

		// Assert

		await waitFor(() => expect(getSavedQueryFilters).toHaveBeenCalled());
		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
	});

	it("Should apply the saved query's sort when it is picked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSortChange } = render({
			savedQueries: [{ ...SAVED_QUERY, sort: DUE_DESCENDING }],
		});

		// Act

		await pick(user, SAVED_QUERY.name);

		// Assert

		await waitFor(() =>
			expect(onSortChange).toHaveBeenCalledWith(DUE_DESCENDING),
		);
	});

	it("Should apply the default sort when a query saved before sorting existed is selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSortChange } = render({
			sort: DUE_DESCENDING,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await pick(user, SAVED_QUERY.name);

		// Assert

		await waitFor(() =>
			expect(onSortChange).toHaveBeenCalledWith(DEFAULT_SEARCH_SORT),
		);
	});

	it("Should restore the saved query's sort when Revert is clicked", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);
		const user = userEvent.setup();
		const { onSortChange } = render({
			sort: DUE_DESCENDING,
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});

		// Act

		await clickRevert(user);

		// Assert

		expect(onSortChange).toHaveBeenCalledWith(DEFAULT_SEARCH_SORT);
	});

	it("Should save the new columns when they differ from the loaded saved query's", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			columns: ["status"],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [{ ...SAVED_QUERY, columns: ["due"] }],
		});
		expect(
			await screen.findByRole("button", { name: /unsaved changes/ }),
		).toBeInTheDocument();

		// Act

		await clickMenuItem(user, "Save changes");

		// Assert

		expect(updateSavedQueryFilters).toHaveBeenCalledWith(
			SAVED_QUERY.id,
			expect.objectContaining({ columns: ["status"] }),
		);
	});

	it("Should not mark unsaved changes when the same columns were picked in another order", async () => {
		// Arrange, Act

		render({
			columns: ["due", "status"],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [{ ...SAVED_QUERY, columns: ["status", "due"] }],
		});
		await waitFor(() => expect(getSavedQueryFilters).toHaveBeenCalled());

		// Assert

		expect(
			screen.queryByRole("button", { name: /unsaved changes/ }),
		).not.toBeInTheDocument();
	});

	it("Should restore the saved query's columns when Revert is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onColumnsChange } = render({
			columns: ["status"],
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [{ ...SAVED_QUERY, columns: ["due"] }],
		});

		// Act

		await clickRevert(user);

		// Assert

		expect(onColumnsChange).toHaveBeenCalledWith(["due"]);
	});

	it("Should show the error when a picked saved query fails to load", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockRejectedValue(
			new Error("Disk full"),
		);
		const user = userEvent.setup();
		const { onFiltersChange } = render({ savedQueries: [SAVED_QUERY] });

		// Act

		await pick(user, SAVED_QUERY.name);

		// Assert

		expect(await screen.findByText(/Disk full/)).toBeInTheDocument();
		expect(onFiltersChange).not.toHaveBeenCalled();
	});

	it("Should load only the last picked query when an earlier one loads slower", async () => {
		// Arrange

		let finishSlow: (filters: SavedQueryFilterDto[]) => void = () => {};
		const slow = new Promise<SavedQueryFilterDto[]>(resolve => {
			finishSlow = resolve;
		});
		const other = { ...SAVED_QUERY, id: "query-2", name: "Other" };
		vi.mocked(getSavedQueryFilters).mockImplementation(id =>
			id === SAVED_QUERY.id
				? slow
				: Promise.resolve(filterDtos([TAGS_FILTER])),
		);
		const user = userEvent.setup();
		const { onLoadedSavedQueryIdChange } = render({
			savedQueries: [SAVED_QUERY, other],
		});

		// Act

		await pick(user, SAVED_QUERY.name);
		await pick(user, other.name);
		await act(async () => finishSlow([]));

		// Assert

		expect(onLoadedSavedQueryIdChange).toHaveBeenCalledExactlyOnceWith(
			other.id,
		);
	});

	it("Should clear an earlier error when the saved query is renamed", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);
		vi.mocked(duplicateSavedQuery).mockRejectedValue(
			new Error("Disk full"),
		);
		vi.mocked(listSavedQueries).mockResolvedValue([SAVED_QUERY]);
		const user = userEvent.setup();
		render({
			loadedSavedQueryId: SAVED_QUERY.id,
			savedQueries: [SAVED_QUERY],
		});
		await clickMenuItem(user, "Duplicate");
		await screen.findByText(/Disk full/);

		// Act

		await clickMenuItem(user, "Rename");
		const dialog = await screen.findByRole("dialog");
		await user.type(within(dialog).getByRole("textbox"), " 2");
		await user.click(
			within(dialog).getByRole("button", { name: "Rename" }),
		);

		// Assert

		await waitFor(() =>
			expect(screen.queryByText(/Disk full/)).not.toBeInTheDocument(),
		);
	});
});
