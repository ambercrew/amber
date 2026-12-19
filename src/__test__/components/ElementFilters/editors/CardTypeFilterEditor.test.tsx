import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CardTypeFilterEditor from "../../../../components/ElementFilters/editors/CardTypeFilterEditor";
import { CardTypeFilter } from "../../../../api/savedSearches/dto/elementFilter";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

const FILTER: CardTypeFilter = {
	id: "1",
	field: "cardType",
	operator: "isAnyOf",
	types: ["cloze"],
};

describe("CardTypeFilterEditor", () => {
	it("Should call onChange with the added type when a new type is selected", async () => {
		// Arrange

		const user = userEvent.setup();
		const onChange = vi.fn();
		renderWithProviders(
			<CardTypeFilterEditor filter={FILTER} onChange={onChange} />,
		);

		// Act

		await user.click(screen.getByPlaceholderText("Select card types"));
		await user.click(await screen.findByText("Basic"));

		// Assert

		expect(onChange).toHaveBeenCalledWith({
			...FILTER,
			types: ["cloze", "basic"],
		});
	});
});
