import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useElementSize } from "@mantine/hooks";
import SearchResultsPanel from "../../../components/SearchResultsTable/SearchResultsPanel";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("@mantine/hooks"), async importOriginal => ({
	...(await importOriginal()),
	useElementSize: vi.fn(),
}));

describe("SearchResultsPanel", () => {
	it.each([
		[400, 2],
		[575, 2],
		[576, 1],
	])(
		"Should lay the toolbar out by its own width when it is %i px wide",
		(width, expectedLines) => {
			// Arrange

			vi.mocked(useElementSize).mockReturnValue({
				ref: vi.fn(),
				width,
				height: 0,
			});

			// Act

			renderWithProviders(
				<SearchResultsPanel
					query="Query"
					filters="Filters"
					actions="Actions"
					columnsMenu={null}>
					{() => "Table"}
				</SearchResultsPanel>,
			);

			// Assert

			const toolbar = screen.getByText("Query").parentElement;
			expect(
				toolbar?.style.gridTemplateAreas.match(/"[^"]+"/g),
			).toHaveLength(expectedLines);
		},
	);

	it.each([
		[400, ["Query", "Actions", "Filters"]],
		[900, ["Query", "Filters", "Actions"]],
	])(
		"Should tab through the toolbar in the order it's seen when it is %i px wide",
		async (width, expected) => {
			// Arrange

			vi.mocked(useElementSize).mockReturnValue({
				ref: vi.fn(),
				width,
				height: 0,
			});
			const user = userEvent.setup();
			renderWithProviders(
				<SearchResultsPanel
					query={<button type="button">Query</button>}
					filters={<button type="button">Filters</button>}
					actions={<button type="button">Actions</button>}
					columnsMenu={null}>
					{() => "Table"}
				</SearchResultsPanel>,
			);

			// Act

			const actual = [];
			while (actual.length < expected.length) {
				await user.tab();
				actual.push(document.activeElement?.textContent);
			}

			// Assert

			expect(actual).toEqual(expected);
		},
	);

	it.each([
		[400, "narrow", false],
		[900, "wide", true],
	])(
		"Should lay out the table and offer the columns by its own width when it is %i px wide",
		(width, layout, offersColumns) => {
			// Arrange

			vi.mocked(useElementSize).mockReturnValue({
				ref: vi.fn(),
				width,
				height: 0,
			});

			// Act

			renderWithProviders(
				<SearchResultsPanel
					query="Query"
					filters="Filters"
					columnsMenu={<button type="button">Columns</button>}>
					{narrow => (narrow ? "narrow" : "wide")}
				</SearchResultsPanel>,
			);

			// Assert

			expect(screen.getByText(layout)).toBeInTheDocument();
			expect(screen.queryAllByRole("button")).toHaveLength(
				offersColumns ? 1 : 0,
			);
		},
	);
});
