import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LapsesFilter } from "../../../../api/savedSearches/dto/elementFilter";
import LapsesFilterEditor from "../../../../components/ElementFilters/editors/LapsesFilterEditor";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

function render() {
	const onChange = vi.fn();
	function Harness() {
		const [filter, setFilter] = useState<LapsesFilter>({
			id: "1",
			field: "lapses",
			operator: "between",
			min: 3,
			max: null,
		});
		return (
			<LapsesFilterEditor
				filter={filter}
				onChange={next => {
					setFilter(next);
					onChange(next);
				}}
			/>
		);
	}
	renderWithProviders(<Harness />);
	return { onChange };
}

describe("LapsesFilterEditor", () => {
	it("Should take the typed number when At least is cleared first", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render();
		const field = screen.getByRole("textbox", { name: "At least" });

		// Act

		await user.clear(field);
		await user.type(field, "5");

		// Assert

		expect(field).toHaveValue("5");
		expect(onChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ min: 5 }),
		);
	});

	it("Should leave the minus sign out when one is typed in At most", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render();

		// Act

		await user.type(screen.getByRole("textbox", { name: "At most" }), "-4");

		// Assert

		expect(onChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ max: 4 }),
		);
	});
});
