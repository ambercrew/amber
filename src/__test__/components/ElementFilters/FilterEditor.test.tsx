import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FilterEditor from "../../../components/ElementFilters/FilterEditor";
import { ElementFilter } from "../../../api/savedSearches/dto/elementFilter";
import { createDefaultFilter } from "../../../components/ElementFilters/utils/createDefaultFilter";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

function render(filter: ElementFilter) {
	const onChange = vi.fn();

	renderWithProviders(
		<FilterEditor
			filter={filter}
			sources={[]}
			profiles={[]}
			onChange={onChange}
		/>,
	);

	return { onChange };
}

describe("FilterEditor", () => {
	it("Should render the NameFilterEditor when the filter's field is name", () => {
		// Arrange, Act

		render(createDefaultFilter("name"));

		// Assert

		expect(screen.getByPlaceholderText("Name")).toBeInTheDocument();
	});

	it("Should render the TagsFilterEditor when the filter's field is tags", () => {
		// Arrange, Act

		render(createDefaultFilter("tags"));

		// Assert

		expect(screen.getByPlaceholderText("Add tags")).toBeInTheDocument();
	});

	it("Should render the DateFilterEditor when the filter's field is dueDate", () => {
		// Arrange, Act

		render(createDefaultFilter("dueDate"));

		// Assert

		expect(screen.getByText("today")).toBeInTheDocument();
	});

	it("Should render the DateFilterEditor when the filter's field is createdDate", () => {
		// Arrange, Act

		render(createDefaultFilter("createdDate"));

		// Assert

		expect(screen.getByLabelText("Days")).toBeInTheDocument();
	});

	it("Should render the BibliographicalSourceFilterEditor when the filter's field is bibliographicalSource", () => {
		// Arrange, Act

		render(createDefaultFilter("bibliographicalSource"));

		// Assert

		expect(
			screen.getByPlaceholderText("Select bibliographical sources"),
		).toBeInTheDocument();
	});

	it("Should render the ElementTypeFilterEditor when the filter's field is elementType", () => {
		// Arrange, Act

		render(createDefaultFilter("elementType"));

		// Assert

		expect(
			screen.getByPlaceholderText("Select element types"),
		).toBeInTheDocument();
	});

	it("Should render the PriorityFilterEditor when the filter's field is priority", () => {
		// Arrange, Act

		render(createDefaultFilter("priority"));

		// Assert

		expect(screen.getByText("Priority 70.00–100.00%")).toBeInTheDocument();
	});

	it("Should render the StudyProfileFilterEditor when the filter's field is studyProfile", () => {
		// Arrange, Act

		render(createDefaultFilter("studyProfile"));

		// Assert

		expect(
			screen.getByPlaceholderText("Select study profiles"),
		).toBeInTheDocument();
	});

	it("Should clear the upper limit when the lapses filter's maximum is emptied", () => {
		// Arrange

		const filter: ElementFilter = {
			id: "filter-1",
			field: "lapses",
			operator: "between",
			min: 2,
			max: 5,
		};
		const { onChange } = render(filter);

		// Act

		fireEvent.change(screen.getByLabelText("At most"), {
			target: { value: "" },
		});

		// Assert

		expect(onChange).toHaveBeenCalledWith({ ...filter, max: null });
	});

	it.each([
		["lastReviewedDate", "never", 1],
		["dueDate", "is not set", 1],
		["createdDate", "is not set", 0],
	] as const)(
		"Should offer a missing date only when it can be (%s)",
		async (field, label, count) => {
			// Arrange

			const user = userEvent.setup();
			render(createDefaultFilter(field));

			// Act

			await user.click(screen.getByRole("combobox"));

			// Assert

			expect(screen.queryAllByText(label)).toHaveLength(count);
		},
	);

	it.each(["priority", "lapses"] as const)(
		"Should exclude the range when is outside is picked (%s)",
		async field => {
			// Arrange

			const user = userEvent.setup();
			const filter = createDefaultFilter(field);
			const { onChange } = render(filter);

			// Act

			await user.click(screen.getByRole("combobox"));
			await user.click(await screen.findByText("is outside"));

			// Assert

			expect(onChange).toHaveBeenCalledWith({
				...filter,
				operator: "outside",
			});
		},
	);
});
