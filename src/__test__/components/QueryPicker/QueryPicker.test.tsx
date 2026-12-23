import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QueryPicker from "../../../components/QueryPicker/QueryPicker";
import {
	getSavedSearchFilters,
	listSavedSearches,
} from "../../../api/savedSearches/api/savedSearchesApi";
import { listStudyProfiles } from "../../../api/study/api/studyProfileApi";
import { listBibliographicalSources } from "../../../api/bibliographicalSources/api/bibliographicalSourcesApi";
import { searchElements } from "../../../api/search/api/searchApi";
import { ElementScopeDto } from "../../../api/savedSearches/dto/elementScopeDto";
import { SavedSearchResponseDto } from "../../../api/savedSearches/dto/savedSearchResponseDto";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../api/savedSearches/api/savedSearchesApi"));
vi.mock(import("../../../api/study/api/studyProfileApi"));
vi.mock(import("../../../api/search/api/searchApi"));
vi.mock(
	import("../../../api/bibliographicalSources/api/bibliographicalSourcesApi"),
);

const RUST: SavedSearchResponseDto = {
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
			value={value}
			onChange={onChange}
			savedSearches={[RUST]}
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
		vi.mocked(listSavedSearches).mockResolvedValue([RUST]);
		vi.mocked(getSavedSearchFilters).mockResolvedValue([
			{ index: 0, filter: NAME_FILTER },
		]);
	});

	it("Should open the builder on the saved search's filters and sort when editing it", async () => {
		// Arrange

		const user = userEvent.setup();
		render({ type: "savedSearch", savedSearchId: RUST.id });

		// Act

		await user.click(screen.getByRole("button", { name: "Set filters" }));

		// Assert

		await screen.findByRole("dialog", { name: "Query" });
		expect(getSavedSearchFilters).toHaveBeenCalledWith(RUST.id);
		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [NAME_FILTER],
				sort: RUST.sort,
			}),
		);
	});

	it("Should keep the saved search selected when its query is used unchanged", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render({
			type: "savedSearch",
			savedSearchId: RUST.id,
		});
		await user.click(screen.getByRole("button", { name: "Set filters" }));
		const dialog = await screen.findByRole("dialog", { name: "Query" });
		await waitFor(() =>
			expect(
				within(dialog).getByRole("combobox", { name: "Saved search" }),
			).toHaveValue("Rust cards"),
		);

		// Act

		await user.click(
			within(dialog).getByRole("button", { name: "Use query" }),
		);

		// Assert

		expect(onChange).toHaveBeenCalledWith({
			type: "savedSearch",
			savedSearchId: RUST.id,
		});
	});

	it("Should offer the filters when nothing is selected", () => {
		// Arrange, Act

		render(null);

		// Assert

		expect(
			screen.getByRole("button", { name: "Set filters" }),
		).toBeInTheDocument();
	});
});
