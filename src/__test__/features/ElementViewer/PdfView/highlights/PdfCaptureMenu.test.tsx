import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Fragment } from "react";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import PdfCaptureMenu from "../../../../../features/ElementViewer/PdfView/highlights/PdfCaptureMenu";
import type {
	AddPdfExtractPiece,
	PdfExtractPiece,
} from "../../../../../features/ElementViewer/PdfView/highlights/usePdfExtractDraft";
import { createExtractAction } from "../../../../../stores/elements/elementsActions";

const { finish, addHighlights, recordReadPoint } = vi.hoisted(() => ({
	finish: vi.fn(),
	addHighlights: vi.fn(),
	recordReadPoint: vi.fn(),
}));
vi.mock("@embedpdf/react/render", () => ({
	SNAPSHOT_TOOL: "snapshot",
	SnapshotMenu: Fragment,
	useSnapshot: () => ({
		page: {},
		rect: { x: 20, y: 80, width: 40, height: 10 },
		image: Promise.resolve({
			blob: async () => ({
				arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
			}),
		}),
	}),
}));
vi.mock("@embedpdf/react/runtime", () => ({
	useDocuments: () => ({ getPageIndex: () => 2 }),
}));
vi.mock("@embedpdf/react/interaction", () => ({
	useInteraction: () => ({ activateDefaultTool: finish }),
	useInteractionState: () => true,
}));
vi.mock(
	"../../../../../features/ElementViewer/PdfView/core/pdfCoreContext",
	() => ({ usePdfCore: () => ({ learningAssetId: "book" }) }),
);
vi.mock(
	"../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightsContext",
	() => ({ usePdfHighlights: () => ({ addHighlights }) }),
);
vi.mock(
	"../../../../../features/ElementViewer/readPoint/readPointContext",
	() => ({ useRecordExtractReadPoint: () => recordReadPoint }),
);
vi.mock(import("../../../../../stores/elements/elementsActions"));

describe("PdfCaptureMenu", () => {
	it("Should create one ordinary image extract with the original page rectangle when confirmed twice", async () => {
		// Arrange
		vi.mocked(createExtractAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		renderWithProviders(<PdfCaptureMenu />);
		const save = screen.getByRole("button", { name: /Extract/ });

		// Act
		fireEvent.click(save);
		fireEvent.click(save);

		// Assert
		await waitFor(() => expect(finish).toHaveBeenCalledOnce());
		expect(createExtractAction).toHaveBeenCalledOnce();
		const [extract] = vi.mocked(createExtractAction).mock.calls[0];
		expect(extract.pdfRegions).toHaveLength(1);
		const annotation = extract.pdfRegions?.[0];
		expect(extract.meta).toMatchObject({
			parent: { type: "learningAsset", id: "book" },
			origin: { type: "inherited" },
		});
		expect(extract.content).toContain("data:image/png;base64,AQID");
		expect(extract.content).toContain('"type":"image"');
		expect(annotation).toMatchObject({
			pageIndex: 2,
			rect: { origin: { x: 20, y: 80 }, size: { width: 40, height: 10 } },
			custom: { elementId: extract.id, elementType: "extract" },
		});
		expect(addHighlights).toHaveBeenCalledWith([annotation], true);
		expect(recordReadPoint).toHaveBeenCalledWith(3, 0);
	});

	it("Should collect the captured image and region without creating an extract when added to a draft", async () => {
		// Arrange

		const pieces: PdfExtractPiece[] = [];
		const addPiece = vi.fn<AddPdfExtractPiece>(async read => {
			const piece = await read();
			if (piece) pieces.push(piece);
			return !!piece;
		});
		renderWithProviders(<PdfCaptureMenu onAddPiece={addPiece} />);

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Add to extract" }),
		);

		// Assert

		await waitFor(() => expect(finish).toHaveBeenCalledOnce());
		expect(addPiece).toHaveBeenCalledOnce();
		expect(pieces[0].html).toContain("data:image/png;base64,AQID");
		expect(pieces[0].regions).toEqual([
			{ pageIndex: 2, rect: { x: 20, y: 80, width: 40, height: 10 } },
		]);
		expect(createExtractAction).not.toHaveBeenCalled();
		expect(addHighlights).not.toHaveBeenCalled();
	});
});
