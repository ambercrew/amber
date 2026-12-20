import { act, screen } from "@testing-library/react";
import {
	AiContextButtonLabel,
	CollectButtonLabel,
} from "../../../../features/ElementViewer/components/AddedButtonParts";
import { addAiContextSnippet } from "../../../../stores/aiContext/aiContextReducer";
import { pieceCollected } from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { setupStore } from "../../../../stores/store";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

describe("AddedButtonParts", () => {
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

	it("Should say Added for a moment when a snippet is added to the AI context", async () => {
		// Arrange

		const store = setupStore();
		renderWithProviders(<AiContextButtonLabel />, { store });

		// Act

		act(() => {
			store.dispatch(addAiContextSnippet("Selected passage"));
		});

		// Assert

		expect(screen.getByText("Added")).toBeInTheDocument();
		await act(() => vi.advanceTimersByTimeAsync(2000));
		expect(screen.getByText("AI context")).toBeInTheDocument();
	});
});
