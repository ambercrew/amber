import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ElementsBrowser from "../../../../features/ElementsBrowser/components/ElementsBrowser";
import { TagsFilter } from "../../../../api/savedSearches/dto/elementFilter";
import { SearchElementResultDto } from "../../../../api/search/dto/searchElementResultDto";
import { listBibliographicalSources } from "../../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { listStudyProfiles } from "../../../../api/study/api/studyProfileApi";
import { listSavedSearches } from "../../../../api/savedSearches/api/savedSearchesApi";
import { searchElements } from "../../../../api/search/api/searchApi";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import { DEFAULT_SEARCH_SORT } from "../../../../utils/searchSort";
import { SAVED_SEARCHES_CHANGED } from "../../../../types/events/savedSearchesChangedEvent";

vi.mock(
	import("../../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);
vi.mock(import("../../../../api/study/api/studyProfileApi"));
vi.mock(import("../../../../api/savedSearches/api/savedSearchesApi"));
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
	},
	{
		type: "extract",
		id: "extract-1",
		name: "Chain rule extract",
		priority: { position: 2, total: 3, percentile: 50 },
		due: null,
		tags: [],
	},
	{
		type: "card",
		id: "card-1",
		name: "Chain rule card",
		priority: { position: 3, total: 3, percentile: 10 },
		due: null,
		tags: [],
	},
];

function render(memoryRouterProps?: { initialEntries: object[] }) {
	return renderWithProviders(<ElementsBrowser />, {
		memoryRouterProps,
	});
}

async function addTagsFilter(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Filter" }));
	await user.click(await screen.findByRole("menuitem", { name: "Tags" }));
}

describe("ElementsBrowser", () => {
	beforeEach(() => {
		vi.mocked(listBibliographicalSources).mockResolvedValue([]);
		vi.mocked(listStudyProfiles).mockResolvedValue([]);
		vi.mocked(listSavedSearches).mockResolvedValue([]);
		vi.mocked(searchElements).mockResolvedValue(RESULTS);
	});

	it("Should render the page title and subtitle when mounted", async () => {
		// Arrange, Act

		render();

		// Assert

		expect(
			screen.getByRole("heading", { name: "Browser" }),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Search and filter every element/),
		).toBeInTheDocument();
		await waitFor(() => expect(searchElements).toHaveBeenCalled());
	});

	it("Should load sources, profiles, saved searches, and results when mounted", async () => {
		// Arrange, Act

		render();

		// Assert

		expect(listBibliographicalSources).toHaveBeenCalled();
		expect(listStudyProfiles).toHaveBeenCalled();
		expect(listSavedSearches).toHaveBeenCalled();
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

	it("Should show the number of results in the selection row when nothing is selected", async () => {
		// Arrange, Act

		render();

		// Assert

		expect(await screen.findByText("3 results")).toBeInTheDocument();
	});

	it("Should add a filter chip and re-run search when a filter is added", async () => {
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
		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [expect.objectContaining({ field: "tags" })],
				sort: DEFAULT_SEARCH_SORT,
			}),
		);
	});

	it("Should remove a filter chip and re-run search when the filter is removed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			initialEntries: [
				{
					pathname: "/browser",
					state: {
						elementsBrowser: {
							filters: [TAGS_FILTER],
							loadedSavedSearchId: null,
							selectedIds: [],
						},
					},
				},
			],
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

	it("Should restore filters and selected rows from location state when mounted", async () => {
		// Arrange, Act

		render({
			initialEntries: [
				{
					pathname: "/browser",
					state: {
						elementsBrowser: {
							filters: [TAGS_FILTER],
							loadedSavedSearchId: null,
							selectedIds: [
								{ type: "learningAsset", id: "asset-1" },
							],
						},
					},
				},
			],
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

	it("Should search with the sort from location state when mounted", async () => {
		// Arrange, Act

		render({
			initialEntries: [
				{
					pathname: "/",
					state: {
						elementsBrowser: {
							filters: [],
							loadedSavedSearchId: null,
							selectedIds: [],
							sort: { column: "priority", direction: "desc" },
						},
					},
				},
			],
		});

		// Assert

		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [],
				sort: { column: "priority", direction: "desc" },
			}),
		);
	});

	it("Should list a saved search created elsewhere when saved searches change", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await waitFor(() => expect(listSavedSearches).toHaveBeenCalled());
		vi.mocked(listSavedSearches).mockResolvedValue([
			{
				id: "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10",
				createdAt: "2026-01-01T00:00:00Z",
				modifiedAt: "2026-01-01T00:00:00Z",
				name: "Plants",
				sort: null,
			},
		]);

		// Act

		await act(async () => {
			window.dispatchEvent(new Event(SAVED_SEARCHES_CHANGED));
		});
		await user.click(
			screen.getByRole("button", { name: /Untitled search/ }),
		);

		// Assert

		expect(await screen.findByText("Plants")).toBeInTheDocument();
	});
});
