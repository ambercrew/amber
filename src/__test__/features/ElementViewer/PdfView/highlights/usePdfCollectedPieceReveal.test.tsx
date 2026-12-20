import { act } from "@testing-library/react";
import { usePdfCollectedPieceReveal } from "../../../../../features/ElementViewer/PdfView/highlights/usePdfCollectedPieceReveal";
import {
	PdfCoreContext,
	PdfCoreValue,
} from "../../../../../features/ElementViewer/PdfView/core/pdfCoreContext";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import { setupStore } from "../../../../../stores/store";
import { pieceCollected } from "../../../../../stores/collectedPieces/collectedPiecesReducer";
import { runReadingCommand } from "../../../../../commands/readingCommands";

const RECT = { x: 10, y: 20, width: 30, height: 40 };

function Host() {
	usePdfCollectedPieceReveal();
	return null;
}

describe("usePdfCollectedPieceReveal", () => {
	it("Should go to a PDF piece's first region when asked to reveal it", () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			pieceCollected({
				id: "a",
				preview: "a",
				content: "",
				source: {
					kind: "pdf",
					regions: [{ pageIndex: 2, rect: RECT }],
				},
			}),
		);
		const goToPage = vi.fn();
		renderWithProviders(
			<PdfCoreContext value={{ goToPage } as unknown as PdfCoreValue}>
				<Host />
			</PdfCoreContext>,
			{ store },
		);

		// Act

		act(() => {
			store.dispatch(
				runReadingCommand({
					type: "reveal-collected-piece",
					pieceId: "a",
				}),
			);
		});

		// Assert

		expect(goToPage).toHaveBeenCalledWith(3, { rect: RECT });
	});
});
