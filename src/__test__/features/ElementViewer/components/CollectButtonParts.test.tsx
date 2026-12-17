import { act, screen } from "@testing-library/react";
import { CollectButtonLabel } from "../../../../features/ElementViewer/components/CollectButtonParts";
import { pieceCollected } from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { setupStore } from "../../../../stores/store";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

describe("CollectButtonLabel", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("Should say Added for a moment when a piece is collected", async () => {
		// Arrange

		const store = setupStore();
		renderWithProviders(<CollectButtonLabel />, { store });

		// Act

		act(() => {
			store.dispatch(
				pieceCollected({
					id: "a",
					preview: "a",
					content: "",
					source: { kind: "pdf", regions: [] },
				}),
			);
		});

		// Assert

		expect(screen.getByText("Added")).toBeInTheDocument();
		await act(() => vi.advanceTimersByTimeAsync(2000));
		expect(screen.getByText("Collect")).toBeInTheDocument();
	});
});
