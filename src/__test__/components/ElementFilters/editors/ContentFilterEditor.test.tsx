import { fireEvent, screen } from "@testing-library/react";
import ContentFilterEditor from "../../../../components/ElementFilters/editors/ContentFilterEditor";
import { ContentFilter } from "../../../../api/savedQueries/dto/elementFilter";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

const FILTER: ContentFilter = {
	id: "1",
	field: "content",
	operator: "doesNotContain",
	value: "",
};

describe("ContentFilterEditor", () => {
	it("Should change only the value when text is typed", () => {
		// Arrange

		const onChange = vi.fn();
		renderWithProviders(
			<ContentFilterEditor filter={FILTER} onChange={onChange} />,
		);

		// Act

		fireEvent.change(screen.getByPlaceholderText("Text"), {
			target: { value: "borrow" },
		});

		// Assert

		expect(onChange).toHaveBeenCalledWith({ ...FILTER, value: "borrow" });
	});
});
