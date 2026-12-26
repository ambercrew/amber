import { useHeaderSecondaryText } from "../../hooks/useHeaderSecondaryText";
import { selectHeaderSecondaryText } from "../../stores/app/appSelectors";
import { renderWithProviders } from "../test-utils/renderWithProviders";

function Page({ text }: { text?: string }) {
	useHeaderSecondaryText({ text });
	return null;
}

describe("useHeaderSecondaryText", () => {
	it("Should follow the page's text when it changes", () => {
		// Arrange

		const { store, rerender } = renderWithProviders(
			<Page key="page" text="3 parts" />,
		);
		const before = selectHeaderSecondaryText(store.getState());

		// Act

		rerender(<Page text="4 parts" />);

		// Assert

		expect(before?.text).toBe("3 parts");
		expect(selectHeaderSecondaryText(store.getState())?.text).toBe(
			"4 parts",
		);
	});

	it.each([
		["the page has no text anymore", <Page key="page" />],
		["the page closes", null],
	])("Should clear the text when %s", (_, next) => {
		// Arrange

		const { store, rerender } = renderWithProviders(
			<Page key="page" text="3 parts" />,
		);

		// Act

		rerender(next);

		// Assert

		expect(selectHeaderSecondaryText(store.getState())).toBeNull();
	});
});
