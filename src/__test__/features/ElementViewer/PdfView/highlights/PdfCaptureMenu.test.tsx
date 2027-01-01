import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Fragment } from "react";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import PdfCaptureMenu from "../../../../../features/ElementViewer/PdfView/highlights/PdfCaptureMenu";
import { collectionOpened } from "../../../../../stores/collectedPieces/collectedPiecesReducer";
import { attachAiPicture } from "../../../../../api/aiIntegration/api/aiApi";
import SettingsDto from "../../../../../api/settings/dto/settingsDto";
import { createExtractAction } from "../../../../../stores/elements/elementsActions";

const { snapshot, finish, addHighlights, recordReadPoint } = vi.hoisted(() => ({
	snapshot: {
		page: {},
		rect: { x: 20, y: 80, width: 40, height: 10 },
		image: Promise.resolve({
			blob: async () => ({
				arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
			}),
		}),
	},
	finish: vi.fn(),
	addHighlights: vi.fn(),
	recordReadPoint: vi.fn(),
}));
vi.mock("@embedpdf/react/render", () => ({
	SNAPSHOT_TOOL: "snapshot",
	SnapshotMenu: Fragment,
	useSnapshot: () => snapshot,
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
vi.mock(import("../../../../../api/aiIntegration/api/aiApi"));

describe("PdfCaptureMenu", () => {
	beforeEach(() => {
		finish.mockReset();
		recordReadPoint.mockReset();
	});

	it("Should stay open with the piece after collecting until something else is pressed", async () => {
		// Arrange
		const { store } = renderWithProviders(<PdfCaptureMenu />);
		act(() => {
			store.dispatch(
				collectionOpened({
					elementId: { type: "learningAsset", id: "book" },
					saved: [],
				}),
			);
		});

		// Act
		fireEvent.click(screen.getByRole("button", { name: /Collect/ }));

		// Assert
		const count = await screen.findByText("1 piece");
		expect(recordReadPoint).toHaveBeenCalledExactlyOnceWith(3, 0);
		fireEvent.pointerDown(count);
		expect(finish).not.toHaveBeenCalled();
		fireEvent.pointerDown(document.body);
		expect(finish).toHaveBeenCalledOnce();
	});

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

	it("Should attach the area to the AI chat and stay open when it is added to the AI context", async () => {
		// Arrange
		vi.mocked(attachAiPicture).mockResolvedValue("figure");
		const { store } = renderWithProviders(<PdfCaptureMenu />, {
			preloadedState: {
				settings: { settings: { enableAi: true } as SettingsDto },
			},
		});

		// Act
		fireEvent.click(screen.getByRole("button", { name: /AI context/i }));

		// Assert
		await waitFor(() =>
			expect(store.getState().ai.pictures).toEqual(["figure"]),
		);
		expect(attachAiPicture).toHaveBeenCalledExactlyOnceWith({
			src: "data:image/png;base64,AQID",
		});
		expect(finish).not.toHaveBeenCalled();
	});
});
