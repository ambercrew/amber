import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResultsContextMenu from "../../../../../features/ElementsBrowser/components/BulkActions/ResultsContextMenu";
import { setElementsStatus } from "../../../../../api/study/api/studyApi";
import { useIsCoarsePointer } from "../../../../../hooks/useIsCoarsePointer";
import { SearchElementResultDto } from "../../../../../api/search/dto/searchElementResultDto";
import { SEARCH_RESULT_DEFAULTS } from "../../../../test-utils/searchResultDefaults";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../hooks/useIsCoarsePointer"));
vi.mock(import("../../../../../api/study/api/studyApi"));
vi.mock(import("../../../../../api/elements/api/elementsApi"));

const RESULTS: SearchElementResultDto[] = ["One", "Two", "Three"].map(
	(name, index) => ({
		type: "extract",
		id: `extract-${index}`,
		name,
		priority: { position: index + 1, total: 3, percentile: index * 50 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	}),
);

function render(selectedResults: SearchElementResultDto[] = []) {
	const onClearSelection = vi.fn();
	renderWithProviders(
		<ResultsContextMenu
			results={RESULTS}
			selectedResults={selectedResults}
			profiles={[]}
			sources={[]}
			onClearSelection={onClearSelection}
			onActionComplete={vi.fn()}>
			<table>
				<thead>
					<tr>
						<th>Header</th>
					</tr>
				</thead>
				<tbody>
					{RESULTS.map((result, index) => (
						<tr key={result.id} data-index={index}>
							<td>{`Row ${result.name}`}</td>
						</tr>
					))}
				</tbody>
			</table>
		</ResultsContextMenu>,
	);
	return { onClearSelection };
}

async function finishFromMenu() {
	await userEvent.click(await screen.findByText("Set status"));
	fireEvent.click(await screen.findByText("Finished"));
}

describe("ResultsContextMenu", () => {
	beforeEach(() => {
		vi.mocked(useIsCoarsePointer).mockReturnValue(false);
		vi.mocked(setElementsStatus).mockReset().mockResolvedValue(1);
	});

	it("Should act on that row alone and keep the selection when the row isn't selected", async () => {
		// Arrange

		const { onClearSelection } = render([RESULTS[0], RESULTS[1]]);
		fireEvent.contextMenu(screen.getByText("Row Three"));

		// Act

		await finishFromMenu();

		// Assert

		await vi.waitFor(() =>
			expect(setElementsStatus).toHaveBeenCalledWith(
				[{ type: "extract", id: "extract-2" }],
				"finished",
			),
		);
		expect(onClearSelection).not.toHaveBeenCalled();
	});

	it("Should act on the whole selection when the row is part of it", async () => {
		// Arrange

		const { onClearSelection } = render([RESULTS[0], RESULTS[1]]);
		fireEvent.contextMenu(screen.getByText("Row Two"));
		await screen.findByText("2 selected elements");

		// Act

		await finishFromMenu();

		// Assert

		await vi.waitFor(() => expect(onClearSelection).toHaveBeenCalled());
		expect(setElementsStatus).toHaveBeenCalledWith(
			[
				{ type: "extract", id: "extract-0" },
				{ type: "extract", id: "extract-1" },
			],
			"finished",
		);
	});

	it("Should link to the element when a single row is right-clicked", async () => {
		// Arrange

		render();

		// Act

		fireEvent.contextMenu(screen.getByText("Row One"));

		// Assert

		expect(
			await screen.findByRole("menuitem", { name: "Open" }),
		).toHaveAttribute("href", expect.stringContaining("extract-0"));
	});

	it("Should not open when the header is right-clicked", () => {
		// Arrange

		render();

		// Act

		fireEvent.contextMenu(screen.getByText("Header"));

		// Assert

		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	});

	it("Should act on the pressed row when a long press opens the menu", async () => {
		// Arrange

		render();
		fireEvent.contextMenu(screen.getByText("Row One"));
		await screen.findByText("One");

		// Act

		fireEvent.touchStart(screen.getByText("Row Two"), {
			touches: [{ clientX: 1, clientY: 1 }],
		});

		// Assert

		expect(await screen.findByText("Two")).toBeInTheDocument();
		expect(screen.queryByText("One")).not.toBeInTheDocument();
	});

	it("Should let the rows' text be selected when the menu is enabled", () => {
		// Arrange & Act

		render();

		// Assert

		expect(screen.getByRole("table").parentElement).toHaveStyle({
			userSelect: "text",
		});
	});

	it("Should not open when the pointer is coarse", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValue(true);
		render();

		// Act

		fireEvent.contextMenu(screen.getByText("Row One"));

		// Assert

		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	});
});
