import { SEARCH_RESULT_DEFAULTS } from "../../test-utils/searchResultDefaults";
import { formatDateTime } from "../../../utils/formatDate";
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SearchResultsTable from "../../../components/SearchResultsTable/SearchResultsTable";
import { SearchElementResultDto } from "../../../api/search/dto/searchElementResultDto";
import { ElementId } from "../../../types/elements/elementId";
import { paths } from "../../../paths";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../test-utils/renderWithProviders";
import { DEFAULT_SEARCH_SORT } from "../../../utils/searchSort";
import { SearchResultColumn } from "../../../components/SearchResultsTable/searchResultColumns";
import { SearchSortDto } from "../../../api/search/dto/searchSortDto";

const CARD_RESULT: SearchElementResultDto = {
	type: "card",
	id: "card-1",
	name: "Card one",
	priority: { position: 1, total: 10, percentile: 50 },
	due: "2026-01-01T00:00:00.000Z",
	tags: ["math"],
	...SEARCH_RESULT_DEFAULTS,
};

const EXTRACT_RESULT: SearchElementResultDto = {
	type: "extract",
	id: "extract-1",
	name: "Extract one",
	priority: { position: 2, total: 10, percentile: 25.5 },
	due: null,
	tags: [],
	...SEARCH_RESULT_DEFAULTS,
};

const FOLDER_RESULT: SearchElementResultDto = {
	type: "folder",
	id: "folder-1",
	name: "Folder one",
	priority: { position: 3, total: 10, percentile: 10 },
	due: null,
	tags: [],
	...SEARCH_RESULT_DEFAULTS,
};

interface RenderProps {
	results?: SearchElementResultDto[];
	selectedIds?: ElementId[];
	sort?: SearchSortDto;
	columns?: SearchResultColumn[];
}

function render({
	results = [],
	selectedIds = [],
	sort = DEFAULT_SEARCH_SORT,
	columns = ["type", "priority", "due", "tags"],
}: RenderProps = {}) {
	const onSelectionChange = vi.fn();
	const onSortChange = vi.fn();

	renderWithProviders(
		<SearchResultsTable
			results={results}
			sort={sort}
			onSortChange={onSortChange}
			columns={columns}
			maxHeight="50dvh"
			profileNames={new Map([["profile-1", "Languages"]])}
			sourceTitles={new Map([["source-1", "Some book"]])}
			selection={{ selectedIds, onSelectionChange }}
		/>,
	);

	return { onSelectionChange, onSortChange };
}

describe("SearchResultsTable", () => {
	it("Should show the empty state when results is empty", () => {
		// Arrange, Act

		render();

		// Assert

		expect(
			screen.getByText("No elements match the current filters."),
		).toBeInTheDocument();
	});

	it("Should render a row per result with name, type, priority, due, and tags", () => {
		// Arrange, Act

		render({ results: [CARD_RESULT] });

		// Assert

		expect(screen.getByText(CARD_RESULT.name)).toBeInTheDocument();
		expect(screen.getByText("Card")).toBeInTheDocument();
		expect(screen.getByText("50.00%")).toBeInTheDocument();
		expect(
			screen.getByText(
				new Date(CARD_RESULT.due!).toLocaleDateString(undefined, {
					dateStyle: "medium",
				}),
			),
		).toBeInTheDocument();
		expect(screen.getByText("math")).toBeInTheDocument();
	});

	it('Should render "—" for due when the result has no due date', () => {
		// Arrange, Act

		render({ results: [EXTRACT_RESULT] });

		// Assert

		expect(screen.getByText("—")).toBeInTheDocument();
	});

	it("Should call onSelectionChange with all result ids when the header checkbox is toggled with none selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT],
			selectedIds: [],
		});

		// Act

		await user.click(screen.getByLabelText("Select all results"));

		// Assert

		expect(onSelectionChange).toHaveBeenCalledWith([
			{ type: CARD_RESULT.type, id: CARD_RESULT.id },
			{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
		]);
	});

	it("Should call onSelectionChange with an empty array when the header checkbox is toggled with all selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT],
			selectedIds: [
				{ type: CARD_RESULT.type, id: CARD_RESULT.id },
				{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
			],
		});

		// Act

		await user.click(screen.getByLabelText("Select all results"));

		// Assert

		expect(onSelectionChange).toHaveBeenCalledWith([]);
	});

	it("Should show the header checkbox as indeterminate when some but not all results are selected", () => {
		// Arrange, Act

		render({
			results: [CARD_RESULT, EXTRACT_RESULT],
			selectedIds: [{ type: CARD_RESULT.type, id: CARD_RESULT.id }],
		});
		const checkbox = screen.getByLabelText(
			"Select all results",
		) as HTMLInputElement;

		// Assert

		expect(checkbox).toHaveProperty("indeterminate", true);
	});

	it("Should not show the header checkbox as indeterminate when no results are selected", () => {
		// Arrange, Act

		render({ results: [CARD_RESULT, EXTRACT_RESULT], selectedIds: [] });
		const checkbox = screen.getByLabelText(
			"Select all results",
		) as HTMLInputElement;

		// Assert

		expect(checkbox).toHaveProperty("indeterminate", false);
	});

	it("Should call onSelectionChange adding the row's id when its checkbox is clicked and it was not selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT],
			selectedIds: [{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id }],
		});

		// Act

		await user.click(screen.getByLabelText(`Select ${CARD_RESULT.name}`));

		// Assert

		expect(onSelectionChange).toHaveBeenCalledWith([
			{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
			{ type: CARD_RESULT.type, id: CARD_RESULT.id },
		]);
	});

	it("Should call onSelectionChange removing the row's id when its checkbox is clicked and it was selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT],
			selectedIds: [
				{ type: CARD_RESULT.type, id: CARD_RESULT.id },
				{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
			],
		});

		// Act

		await user.click(screen.getByLabelText(`Select ${CARD_RESULT.name}`));

		// Assert

		expect(onSelectionChange).toHaveBeenCalledWith([
			{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
		]);
	});

	it("Should select every row between the last clicked row and a shift-clicked row", () => {
		// Arrange

		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT, FOLDER_RESULT],
			selectedIds: [],
		});

		// Act

		fireEvent.click(screen.getByLabelText(`Select ${CARD_RESULT.name}`));
		fireEvent.click(screen.getByLabelText(`Select ${FOLDER_RESULT.name}`), {
			shiftKey: true,
		});

		// Assert

		expect(onSelectionChange).toHaveBeenLastCalledWith([
			{ type: CARD_RESULT.type, id: CARD_RESULT.id },
			{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
			{ type: FOLDER_RESULT.type, id: FOLDER_RESULT.id },
		]);
	});

	it("Should select from where the last clicked row is now when the results were reordered", () => {
		// Arrange

		const onSelectionChange = vi.fn();
		const table = (results: SearchElementResultDto[]) => (
			<SearchResultsTable
				results={results}
				sort={DEFAULT_SEARCH_SORT}
				onSortChange={vi.fn()}
				columns={[]}
				selection={{ selectedIds: [], onSelectionChange }}
			/>
		);
		const { rerender } = renderWithProviders(
			table([CARD_RESULT, EXTRACT_RESULT, FOLDER_RESULT]),
		);
		fireEvent.click(screen.getByLabelText(`Select ${CARD_RESULT.name}`));

		// Act

		rerender(table([EXTRACT_RESULT, FOLDER_RESULT, CARD_RESULT]));
		fireEvent.click(screen.getByLabelText(`Select ${FOLDER_RESULT.name}`), {
			shiftKey: true,
		});

		// Assert

		expect(onSelectionChange).toHaveBeenLastCalledWith([
			{ type: FOLDER_RESULT.type, id: FOLDER_RESULT.id },
			{ type: CARD_RESULT.type, id: CARD_RESULT.id },
		]);
	});

	it("Should select the row when it is clicked outside its name", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT],
		});

		// Act

		await user.click(screen.getByText("50.00%"));

		// Assert

		expect(onSelectionChange).toHaveBeenCalledExactlyOnceWith([
			{ type: CARD_RESULT.type, id: CARD_RESULT.id },
		]);
	});

	it("Should select every row in between when a row is clicked and another shift-clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({
			results: [CARD_RESULT, EXTRACT_RESULT, FOLDER_RESULT],
		});

		// Act

		await user.click(screen.getByText("50.00%"));
		await user.keyboard("{Shift>}");
		await user.click(screen.getByText("10.00%"));
		await user.keyboard("{/Shift}");

		// Assert

		expect(onSelectionChange).toHaveBeenLastCalledWith([
			{ type: CARD_RESULT.type, id: CARD_RESULT.id },
			{ type: EXTRACT_RESULT.type, id: EXTRACT_RESULT.id },
			{ type: FOLDER_RESULT.type, id: FOLDER_RESULT.id },
		]);
	});

	it("Should open the element without selecting its row when the name is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onSelectionChange } = render({ results: [CARD_RESULT] });

		// Act

		await user.click(screen.getByText(CARD_RESULT.name));

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			paths.element(CARD_RESULT.type, CARD_RESULT.id),
		);
		expect(onSelectionChange).not.toHaveBeenCalled();
	});

	it("Should not select the row when its text is being selected", () => {
		// Arrange

		const { onSelectionChange } = render({ results: [CARD_RESULT] });
		const priority = screen.getByText("50.00%");
		window.getSelection()?.selectAllChildren(priority);

		// Act

		fireEvent.click(priority);
		window.getSelection()?.removeAllRanges();

		// Assert

		expect(onSelectionChange).not.toHaveBeenCalled();
	});

	it("Should select the row on Shift+click when other text is selected", () => {
		// Arrange

		const { onSelectionChange } = render({ results: [CARD_RESULT] });
		const priority = screen.getByText("50.00%");
		window.getSelection()?.selectAllChildren(priority);

		// Act

		fireEvent.click(priority, { shiftKey: true });
		window.getSelection()?.removeAllRanges();

		// Assert

		expect(onSelectionChange).toHaveBeenCalledOnce();
	});

	it("Should link each row's name to the correct element path", () => {
		// Arrange, Act

		render({ results: [CARD_RESULT] });
		const row = screen.getByText(CARD_RESULT.name).closest("tr");

		// Assert

		expect(row).not.toBeNull();
		expect(
			within(row!).getByText(CARD_RESULT.name).closest("a"),
		).toHaveAttribute(
			"href",
			paths.element(CARD_RESULT.type, CARD_RESULT.id),
		);
	});

	it("Should sort ascending by a column when its header is clicked", () => {
		// Arrange

		const { onSortChange } = render({ results: [CARD_RESULT] });

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Type" }));

		// Assert

		expect(onSortChange).toHaveBeenCalledWith({
			column: "type",
			direction: "asc",
		});
	});

	it("Should flip the direction when the sorted column's header is clicked", () => {
		// Arrange

		const { onSortChange } = render({
			results: [CARD_RESULT],
			sort: { column: "due", direction: "asc" },
		});

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Due" }));

		// Assert

		expect(onSortChange).toHaveBeenCalledWith({
			column: "due",
			direction: "desc",
		});
	});

	it("Should mark only the sorted column with its direction when results are sorted", () => {
		// Arrange, Act

		render({
			results: [CARD_RESULT],
			sort: { column: "priority", direction: "desc" },
		});

		// Assert

		expect(
			screen.getByRole("columnheader", { name: "Priority" }),
		).toHaveAttribute("aria-sort", "descending");
		expect(
			screen.getByRole("columnheader", { name: "Name" }),
		).not.toHaveAttribute("aria-sort");
	});

	it("Should show the values of the optional columns when they're picked", () => {
		// Arrange, Act

		render({
			results: [
				{
					...CARD_RESULT,
					status: "suspended",
					lapses: 7,
					studyProfileId: "profile-1",
					bibliographicalSourceId: "source-1",
				},
			],
			columns: ["source", "studyProfile", "lapses", "status"],
		});

		// Assert

		expect(
			screen
				.getAllByRole("columnheader")
				.slice(1)
				.map(header => header.textContent),
		).toEqual(["Name", "Status", "Lapses", "Study profile", "Source"]);
		for (const value of ["Suspended", "7", "Languages", "Some book"])
			expect(screen.getByText(value)).toBeInTheDocument();
	});

	it("Should show the first tag and all of them in a tooltip when there are several", async () => {
		// Arrange

		const user = userEvent.setup();
		render({
			results: [{ ...CARD_RESULT, tags: ["math", "physics", "logic"] }],
		});

		// Act

		await user.hover(screen.getByText("math"));

		// Assert

		expect(screen.getByText("+2")).toBeInTheDocument();
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"math, physics, logic",
		);
	});

	it("Should show the exact time in a tooltip when a date is hovered", async () => {
		// Arrange

		const user = userEvent.setup();
		const due = new Date(CARD_RESULT.due!);
		render({ results: [CARD_RESULT] });

		// Act

		await user.hover(
			screen.getByText(
				due.toLocaleDateString(undefined, { dateStyle: "medium" }),
			),
		);

		// Assert

		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			formatDateTime(due),
		);
	});
});
