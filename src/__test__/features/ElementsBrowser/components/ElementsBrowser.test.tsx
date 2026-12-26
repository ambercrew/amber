import { DEFAULT_COLUMNS } from "../../../../components/SearchResultsTable/searchResultColumns";
import { ElementsBrowserState } from "../../../../stores/elementsBrowser/elementsBrowserReducer";
import { SEARCH_RESULT_DEFAULTS } from "../../../test-utils/searchResultDefaults";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { listen } from "@tauri-apps/api/event";
import { ELEMENTS_TRASHED_EVENT } from "../../../../api/trash/events/elementsTrashedEvent";
import { setTree } from "../../../../stores/elements/elementsReducer";
import userEvent from "@testing-library/user-event";
import ElementsBrowser from "../../../../features/ElementsBrowser/components/ElementsBrowser";
import { TagsFilter } from "../../../../api/savedQueries/dto/elementFilter";
import { SearchElementResultDto } from "../../../../api/search/dto/searchElementResultDto";
import { listBibliographicalSources } from "../../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { listStudyProfiles } from "../../../../api/study/api/studyProfileApi";
import {
	getSavedQueryFilters,
	listSavedQueries,
} from "../../../../api/savedQueries/api/savedQueriesApi";
import { searchElements } from "../../../../api/search/api/searchApi";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import { DEFAULT_SEARCH_SORT } from "../../../../utils/searchSort";
import { SAVED_QUERIES_CHANGED } from "../../../../types/events/savedQueriesChangedEvent";

vi.mock(
	import("../../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);
vi.mock(import("../../../../api/study/api/studyProfileApi"));
vi.mock(import("../../../../api/savedQueries/api/savedQueriesApi"));
vi.mock(import("../../../../api/search/api/searchApi"));

const TAGS_FILTER: TagsFilter = {
	id: "filter-1",
	field: "tags",
	operator: "isAnyOf",
	tags: ["math"],
};

const RESULTS: SearchElementResultDto[] = [
	{
		type: "learningAsset",
		id: "asset-1",
		name: "Intro to calculus",
		priority: { position: 1, total: 3, percentile: 90 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	},
	{
		type: "extract",
		id: "extract-1",
		name: "Chain rule extract",
		priority: { position: 2, total: 3, percentile: 50 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	},
	{
		type: "card",
		id: "card-1",
		name: "Chain rule card",
		priority: { position: 3, total: 3, percentile: 10 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	},
];

function render(
	browser: Partial<ElementsBrowserState> = {},
	page = <ElementsBrowser />,
) {
	return renderWithProviders(page, {
		preloadedState: {
			elementsBrowser: {
				filters: [],
				sort: DEFAULT_SEARCH_SORT,
				columns: DEFAULT_COLUMNS,
				loadedSavedQueryId: null,
				selectedIds: [],
				narrowColumnPick: null,
				results: null,
				scrollTop: 0,
				rowMeasurements: [],
				resets: 0,
				...browser,
			},
		},
	});
}

async function addTagsFilter(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Filter" }));
	await user.click(await screen.findByRole("option", { name: "Tags" }));
}

describe("ElementsBrowser", () => {
	beforeEach(() => {
		vi.mocked(listBibliographicalSources).mockResolvedValue([]);
		vi.mocked(listStudyProfiles).mockResolvedValue([]);
		vi.mocked(listSavedQueries).mockResolvedValue([]);
		vi.mocked(searchElements).mockResolvedValue(RESULTS);
	});

	it("Should render the page title when mounted", async () => {
		// Arrange, Act

		render();

		// Assert

		expect(
			screen.getByRole("heading", { name: "Browser" }),
		).toBeInTheDocument();
		await waitFor(() => expect(searchElements).toHaveBeenCalled());
	});

	it("Should load sources, profiles, saved queries, and results when mounted", async () => {
		// Arrange, Act

		render();

		// Assert

		expect(listBibliographicalSources).toHaveBeenCalled();
		expect(listStudyProfiles).toHaveBeenCalled();
		expect(listSavedQueries).toHaveBeenCalled();
		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [],
				sort: DEFAULT_SEARCH_SORT,
			}),
		);
		expect(
			await screen.findByText("Intro to calculus"),
		).toBeInTheDocument();
	});

	it("Should show the number of results in the header only while it's open when they load", async () => {
		// Arrange

		const { store, unmount } = render();
		await screen.findByText("Intro to calculus");

		// Act

		const whileOpen = store.getState().app.headerSecondaryText;
		unmount();

		// Assert

		expect(whileOpen).toEqual({
			text: "3 results",
			shortText: "3",
			loading: false,
		});
		expect(store.getState().app.headerSecondaryText).toBeNull();
	});

	it("Should add a filter chip but keep the results when a filter is added without a value", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await screen.findByText("Intro to calculus");
		vi.mocked(searchElements).mockClear();

		// Act

		await addTagsFilter(user);

		// Assert

		expect(
			await screen.findByLabelText("Remove Tags filter"),
		).toBeInTheDocument();
		expect(screen.getByText("Intro to calculus")).toBeInTheDocument();
		expect(searchElements).not.toHaveBeenCalled();
	});

	it("Should remove a filter chip and re-run search when the filter is removed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: null,
			selectedIds: [],
		});
		await screen.findByText("Intro to calculus");
		vi.mocked(searchElements).mockClear();

		// Act

		await user.click(screen.getByLabelText("Remove Tags filter"));

		// Assert

		expect(
			screen.queryByLabelText("Remove Tags filter"),
		).not.toBeInTheDocument();
		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [],
				sort: DEFAULT_SEARCH_SORT,
			}),
		);
	});

	it("Should clear row selection when the filters change", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		const checkbox = await screen.findByLabelText(
			"Select Intro to calculus",
		);
		await user.click(checkbox);
		expect(checkbox).toBeChecked();

		// Act

		await addTagsFilter(user);
		await screen.findByLabelText("Remove Tags filter");

		// Assert

		await waitFor(() => expect(checkbox).not.toBeChecked());
	});

	it("Should clear the selection when Escape is pressed after ticking a row", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		const checkbox = await screen.findByLabelText(
			"Select Intro to calculus",
		);
		await user.click(checkbox);

		// Act

		await user.keyboard("{Escape}");

		// Assert

		expect(checkbox).not.toBeChecked();
	});

	it("Should clear the selection when Escape is pressed with nothing focused", async () => {
		// Arrange

		const user = userEvent.setup();
		render({ selectedIds: [{ type: "learningAsset", id: "asset-1" }] });
		const checkbox = await screen.findByLabelText(
			"Select Intro to calculus",
		);

		// Act

		await user.keyboard("{Escape}");

		// Assert

		expect(checkbox).not.toBeChecked();
	});

	it("Should keep the selection when Escape closes a menu", async () => {
		// Arrange

		const user = userEvent.setup();
		render(
			{ selectedIds: [{ type: "learningAsset", id: "asset-1" }] },
			// Real portals, which the test environment renders in place.
			<MantineProvider env="default">
				<ElementsBrowser />
			</MantineProvider>,
		);
		const checkbox = await screen.findByLabelText(
			"Select Intro to calculus",
		);
		await user.click(screen.getByRole("button", { name: /^Actions/ }));
		const menuItem = await screen.findByText("Set priority");

		// Act

		// Not typed, as jsdom, which has no layout, can't focus the item.
		fireEvent.keyDown(menuItem, { key: "Escape" });

		// Assert

		expect(checkbox).toBeChecked();
	});

	it("Should keep the selection when Escape is pressed in a text field", async () => {
		// Arrange

		const user = userEvent.setup();
		render({ selectedIds: [{ type: "learningAsset", id: "asset-1" }] });
		const checkbox = await screen.findByLabelText(
			"Select Intro to calculus",
		);
		screen.getByRole("combobox", { name: "Saved query" }).focus();

		// Act

		await user.keyboard("{Escape}");

		// Assert

		expect(checkbox).toBeChecked();
	});

	it("Should select every result when mod+A is pressed after ticking a row", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = render();
		await user.click(
			await screen.findByLabelText("Select Intro to calculus"),
		);

		// Act

		await user.keyboard("{Control>}a{/Control}");

		// Assert

		expect(store.getState().elementsBrowser.selectedIds).toEqual(
			RESULTS.map(({ type, id }) => ({ type, id })),
		);
	});

	it("Should leave mod+A to a text field when it is focused", async () => {
		// Arrange

		const { store } = render();
		await screen.findByText("Intro to calculus");
		const field = screen.getByRole("combobox", { name: "Saved query" });

		// Act

		const notPrevented = fireEvent.keyDown(field, {
			key: "a",
			ctrlKey: true,
		});

		// Assert

		expect(notPrevented).toBe(true);
		expect(store.getState().elementsBrowser.selectedIds).toEqual([]);
	});

	it.each(["the tree changes", "elements are trashed"])(
		"Should search again when %s outside the Browser",
		async change => {
			// Arrange

			const { store } = render();
			await screen.findByText("Intro to calculus");
			vi.mocked(searchElements).mockResolvedValue(RESULTS.slice(1));
			const subscriptions = vi
				.mocked(listen)
				.mock.calls.filter(
					([event]) => event === ELEMENTS_TRASHED_EVENT,
				);
			const [, notify] = subscriptions[subscriptions.length - 1];

			// Act

			act(() => {
				if (change === "the tree changes") store.dispatch(setTree([]));
				else
					notify({
						event: ELEMENTS_TRASHED_EVENT,
						id: 1,
						payload: { elementIds: [] },
					});
			});

			// Assert

			await waitFor(() =>
				expect(
					screen.queryByText("Intro to calculus"),
				).not.toBeInTheDocument(),
			);
		},
	);

	it("Should deselect a row for good when it no longer matches", async () => {
		// Arrange

		const { store } = render({
			selectedIds: RESULTS.map(({ type, id }) => ({ type, id })),
		});
		await screen.findByText("Intro to calculus");
		vi.mocked(searchElements).mockResolvedValue(RESULTS.slice(1));

		// Act

		act(() => void store.dispatch(setTree([])));

		// Assert

		await waitFor(() =>
			expect(store.getState().elementsBrowser.selectedIds).toEqual(
				RESULTS.slice(1).map(({ type, id }) => ({ type, id })),
			),
		);
	});

	it("Should restore filters and selected rows from the store when mounted", async () => {
		// Arrange, Act

		render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: null,
			selectedIds: [{ type: "learningAsset", id: "asset-1" }],
		});

		// Assert

		expect(screen.getByLabelText("Remove Tags filter")).toBeInTheDocument();
		expect(
			await screen.findByLabelText("Select Intro to calculus"),
		).toBeChecked();
	});

	it("Should search with the chosen sort when a column header is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await screen.findByText("Intro to calculus");

		// Act

		await user.click(screen.getByRole("button", { name: "Due" }));

		// Assert

		await waitFor(() =>
			expect(searchElements).toHaveBeenLastCalledWith({
				filters: [],
				sort: { column: "due", direction: "asc" },
			}),
		);
	});

	it("Should search with the sort from the store when mounted", async () => {
		// Arrange, Act

		render({
			filters: [],
			loadedSavedQueryId: null,
			selectedIds: [],
			sort: { column: "priority", direction: "desc" },
		});

		// Assert

		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [],
				sort: { column: "priority", direction: "desc" },
			}),
		);
	});

	it("Should list a saved query created elsewhere when saved queries change", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await waitFor(() => expect(listSavedQueries).toHaveBeenCalled());
		vi.mocked(listSavedQueries).mockResolvedValue([
			{
				id: "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10",
				createdAt: "2026-01-01T00:00:00Z",
				modifiedAt: "2026-01-01T00:00:00Z",
				name: "Plants",
				sort: null,
				columns: null,
			},
		]);

		// Act

		await act(async () => {
			window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		});
		await user.click(screen.getByRole("combobox", { name: "Saved query" }));

		// Assert

		expect(await screen.findByText("Plants")).toBeInTheDocument();
	});

	it("Should come back to the same search and selection when left and opened again", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store, unmount } = render();
		await user.click(
			await screen.findByLabelText("Select Intro to calculus"),
		);
		await user.click(screen.getByRole("button", { name: "Due" }));
		unmount();

		// Act

		renderWithProviders(<ElementsBrowser />, { store });

		// Assert

		expect(
			await screen.findByLabelText("Select Intro to calculus"),
		).toBeChecked();
		expect(
			screen.getByRole("columnheader", { name: "Due" }),
		).toHaveAttribute("aria-sort", "ascending");
	});

	it("Should show the last results at once when opened again, then the new ones", async () => {
		// Arrange

		const { store, unmount } = render();
		await screen.findByText("Intro to calculus");
		unmount();
		let finishSearch: (results: SearchElementResultDto[]) => void = vi.fn();
		vi.mocked(searchElements).mockReturnValue(
			new Promise(resolve => (finishSearch = resolve)),
		);

		// Act

		renderWithProviders(<ElementsBrowser />, { store });
		const before = screen.queryByText("Intro to calculus");
		await act(async () => {
			finishSearch([{ ...RESULTS[0], name: "Renamed meanwhile" }]);
			await Promise.resolve();
		});

		// Assert

		expect(before).not.toBeNull();
		expect(screen.getByText("Renamed meanwhile")).toBeInTheDocument();
		expect(screen.queryByText("Intro to calculus")).not.toBeInTheDocument();
	});

	it("Should drop selected elements when they no longer match", async () => {
		// Arrange, Act

		render({
			selectedIds: [
				{ type: "learningAsset", id: "asset-1" },
				{ type: "card", id: "gone" },
			],
		});

		// Assert

		expect(await screen.findByText("1 of 3 selected")).toBeInTheDocument();
	});

	it("Should keep the filters as an unsaved query when the loaded saved query was deleted", async () => {
		// Arrange

		vi.mocked(getSavedQueryFilters).mockResolvedValue([]);

		// Act

		const { store } = render({
			filters: [TAGS_FILTER],
			loadedSavedQueryId: "deleted",
		});
		await screen.findByText("Intro to calculus");

		// Assert

		expect(
			screen.getByRole("combobox", { name: "Saved query" }),
		).toHaveValue("Unsaved query");
		expect(store.getState().elementsBrowser.filters).toEqual([TAGS_FILTER]);
	});

	it("Should show a column and resolve its values when it's picked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await screen.findByText("Intro to calculus");
		await user.click(screen.getByRole("button", { name: "Columns" }));

		// Act

		await user.click(
			await screen.findByRole("menuitemcheckbox", {
				name: "Study profile",
			}),
		);

		// Assert

		expect(
			await screen.findByText("Study profile", { selector: "th *" }),
		).toBeInTheDocument();
		await waitFor(() =>
			expect(searchElements).toHaveBeenLastCalledWith({
				filters: [],
				sort: DEFAULT_SEARCH_SORT,
				includeStudyProfile: true,
			}),
		);
	});

	it("Should remember the column picked on a small screen when it's opened again", async () => {
		// Arrange

		const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(
			query =>
				({
					matches: query.includes("max-width"),
					media: query,
					addEventListener: vi.fn(),
					removeEventListener: vi.fn(),
				}) as never,
		);
		const user = userEvent.setup();
		const { store, unmount } = render();
		await user.click(await screen.findByRole("button", { name: "Status" }));
		await user.click(
			await screen.findByRole("menuitemradio", { name: "Tags" }),
		);

		// Act

		unmount();
		renderWithProviders(<ElementsBrowser />, { store });

		// Assert

		expect(
			await screen.findByRole("columnheader", { name: "Tags" }),
		).toBeInTheDocument();
		matchMedia.mockRestore();
	});

	it("Should offer to study the results when the query's menu is opened", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await screen.findByText("Intro to calculus");

		// Act

		await user.click(
			screen.getByRole("button", { name: "Saved query actions" }),
		);

		// Assert

		expect(
			await screen.findByRole("menuitem", {
				name: "Study these results",
			}),
		).toBeEnabled();
	});
});
