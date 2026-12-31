import { DEFAULT_COLUMNS } from "../../../components/SearchResultsTable/searchResultColumns";
import { SEARCH_RESULT_DEFAULTS } from "../../test-utils/searchResultDefaults";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QueryPicker from "../../../components/QueryPicker/QueryPicker";
import {
	getSavedQueryFilters,
	listSavedQueries,
} from "../../../api/savedQueries/api/savedQueriesApi";
import { listStudyProfiles } from "../../../api/study/api/studyProfileApi";
import { listBibliographicalSources } from "../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { searchElements } from "../../../api/search/api/searchApi";
import { ElementScopeDto } from "../../../api/savedQueries/dto/elementScopeDto";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../api/savedQueries/api/savedQueriesApi"));
vi.mock(import("../../../api/study/api/studyProfileApi"));
vi.mock(import("../../../api/search/api/searchApi"));
vi.mock(
	import("../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);

const RUST: SavedQueryResponseDto = {
	id: "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10",
	createdAt: "2026-01-01T00:00:00Z",
	modifiedAt: "2026-01-01T00:00:00Z",
	name: "Rust cards",
	sort: { column: "name", direction: "desc" },
	columns: null,
};

const NAME_FILTER = {
	id: "f1",
	field: "name" as const,
	operator: "contains" as const,
	value: "Rust",
};

function render(value: ElementScopeDto | null) {
	const onChange = vi.fn();
	renderWithProviders(
		<QueryPicker
			label="Scope"
			storageKey="test"
			value={value}
			onChange={onChange}
			savedQueries={[RUST]}
		/>,
	);
	return { onChange };
}

describe("QueryPicker", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listStudyProfiles).mockResolvedValue([]);
		vi.mocked(listBibliographicalSources).mockResolvedValue([]);
		vi.mocked(searchElements).mockResolvedValue([]);
		vi.mocked(listSavedQueries).mockResolvedValue([RUST]);
		vi.mocked(getSavedQueryFilters).mockResolvedValue([
			{ index: 0, filter: NAME_FILTER },
		]);
	});

	it("Should open the builder on the saved query's filters and sort when editing it", async () => {
		// Arrange

		const user = userEvent.setup();
		render({ type: "savedQuery", savedQueryId: RUST.id });

		// Act

		await user.click(screen.getByRole("button", { name: "Edit query" }));

		// Assert

		await screen.findByRole("dialog", { name: /^Query/ });
		expect(getSavedQueryFilters).toHaveBeenCalledWith(RUST.id);
		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [NAME_FILTER],
				sort: RUST.sort,
			}),
		);
	});

	it("Should keep the saved query selected when its query is used unchanged", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render({
			type: "savedQuery",
			savedQueryId: RUST.id,
		});
		await user.click(screen.getByRole("button", { name: "Edit query" }));
		const dialog = await screen.findByRole("dialog", { name: /^Query/ });
		await waitFor(() =>
			expect(
				within(dialog).getByRole("combobox", { name: "Saved query" }),
			).toHaveValue("Rust cards"),
		);

		// Act

		await user.click(
			within(dialog).getByRole("button", { name: "Use query" }),
		);

		// Assert

		expect(onChange).toHaveBeenCalledWith({
			type: "savedQuery",
			savedQueryId: RUST.id,
		});
	});

	it("Should offer the filters when nothing is selected", () => {
		// Arrange, Act

		render(null);

		// Assert

		expect(
			screen.getByRole("button", { name: "Edit query" }),
		).toBeInTheDocument();
	});

	it.each<[string, ElementScopeDto | null]>([
		["no query", null],
		["an unsaved query", { type: "custom", filters: [NAME_FILTER] }],
		["a saved query", { type: "savedQuery", savedQueryId: RUST.id }],
	])(
		"Should open the builder on the sort and columns %s was last used with",
		async (_, value) => {
			// Arrange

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
			const user = userEvent.setup();
			render(value);
			const open = async () => {
				await user.click(
					screen.getByRole("button", { name: "Edit query" }),
				);
				const dialog = await screen.findByRole("dialog", {
					name: /^Query/,
				});
				await within(dialog).findByText("Card one");
				return dialog;
			};
			let dialog = await open();
			await user.click(
				within(dialog).getByRole("button", { name: "Priority" }),
			);
			await user.click(
				within(dialog).getByRole("button", { name: "Columns" }),
			);
			await user.click(
				await screen.findByRole("menuitemcheckbox", { name: "Lapses" }),
			);
			await user.keyboard("{Escape}");
			await user.click(
				within(dialog).getByRole("button", { name: "Use query" }),
			);
			vi.mocked(searchElements).mockClear();

			// Act

			dialog = await open();

			// Assert

			expect(searchElements).toHaveBeenLastCalledWith(
				expect.objectContaining({
					sort: { column: "priority", direction: "asc" },
				}),
			);
			expect(
				within(dialog).getByRole("columnheader", { name: "Lapses" }),
			).toBeInTheDocument();
		},
	);

	it("Should open the builder on the saved query's own sort when it changed after it was used with another", async () => {
		// Arrange

		window.localStorage.setItem(
			"query-picker.test.view",
			JSON.stringify({
				scope: { type: "savedQuery", savedQueryId: RUST.id },
				savedView: {
					sort: { column: "due", direction: "asc" },
					columns: DEFAULT_COLUMNS,
				},
				view: {
					sort: { column: "priority", direction: "asc" },
					columns: DEFAULT_COLUMNS,
				},
			}),
		);
		const user = userEvent.setup();
		render({ type: "savedQuery", savedQueryId: RUST.id });

		// Act

		await user.click(screen.getByRole("button", { name: "Edit query" }));
		await screen.findByRole("dialog", { name: /^Query/ });

		// Assert

		await waitFor(() =>
			expect(searchElements).toHaveBeenLastCalledWith(
				expect.objectContaining({ sort: RUST.sort }),
			),
		);
	});

	it("Should forget the sort and columns when another query is picked", async () => {
		// Arrange

		window.localStorage.setItem(
			"query-picker.test.view",
			JSON.stringify({ scope: null, savedView: null, view: {} }),
		);
		const user = userEvent.setup();
		render({ type: "custom", filters: [NAME_FILTER] });

		// Act

		await user.click(screen.getByLabelText("Scope", { selector: "input" }));
		await user.click(
			await screen.findByRole("option", { name: "Rust cards" }),
		);

		// Assert

		expect(window.localStorage.getItem("query-picker.test.view")).toBe(
			"null",
		);
	});
});
