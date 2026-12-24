import { screen } from "@testing-library/react";
import SecondaryText from "../../../components/SecondaryText/SecondaryText";
import { useIsSmallScreen } from "../../../hooks/useIsSmallScreen";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../hooks/useIsSmallScreen"), async importOriginal => ({
	...(await importOriginal()),
	useIsSmallScreen: vi.fn(),
}));

describe("SecondaryText", () => {
	it.each([
		[false, "725", false],
		[true, "725", true],
		[true, undefined, false],
	])(
		"Should shorten the text only when the screen is small (%s) and it has a short text (%s)",
		(isSmallScreen, shortText, shortened) => {
			// Arrange

			vi.mocked(useIsSmallScreen).mockReturnValue(isSmallScreen);

			// Act

			renderWithProviders(
				<SecondaryText text="725 results" shortText={shortText} />,
			);

			// Assert

			expect(screen.queryAllByText("725")).toHaveLength(
				shortened ? 1 : 0,
			);
			expect(screen.getByText("725 results")).toBeInTheDocument();
		},
	);

	it("Should show a loader when loading", () => {
		// Arrange

		vi.mocked(useIsSmallScreen).mockReturnValue(false);

		// Act

		renderWithProviders(<SecondaryText text="725 results" loading />);

		// Assert

		expect(screen.getByLabelText("Loading")).toBeInTheDocument();
	});
});
