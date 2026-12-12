import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import PdfToolbar from "../../../../../features/ElementViewer/PdfView/toolbar/PdfToolbar";

const { activateTool, activateDefaultTool, clear, capturing } = vi.hoisted(
	() => ({
		activateTool: vi.fn(),
		activateDefaultTool: vi.fn(),
		clear: vi.fn(),
		capturing: { current: false },
	}),
);
vi.mock("@embedpdf/react/interaction", () => ({
	useInteraction: () => ({ activateTool, activateDefaultTool }),
	useInteractionState: (
		select: (state: { activeToolId: string | null }) => boolean,
	) => select({ activeToolId: capturing.current ? "snapshot" : null }),
}));
vi.mock("@embedpdf/react/render", () => ({ SNAPSHOT_TOOL: "snapshot" }));
vi.mock("@embedpdf/react/selection", () => ({
	useSelection: () => ({ clear }),
}));
vi.mock("@embedpdf/react/stage", () => ({
	useStage: () => ({ zoomIn: vi.fn(), zoomOut: vi.fn(), zoomTo: vi.fn() }),
	useStageState: (
		select: (state: {
			zoomLevel: number;
			currentPageIndex: number;
			pageCount: number;
		}) => number,
	) => select({ zoomLevel: 1, currentPageIndex: 0, pageCount: 3 }),
}));
vi.mock(
	"../../../../../features/ElementViewer/PdfView/core/pdfCoreContext",
	() => ({ usePdfCore: () => ({ goToPage: vi.fn() }) }),
);

describe("PdfToolbar", () => {
	beforeEach(() => {
		capturing.current = false;
	});

	it("Should clear the text selection when a capture starts", () => {
		// Arrange

		renderWithProviders(<PdfToolbar pinned />);

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Capture area" }));

		// Assert

		expect(clear).toHaveBeenCalledOnce();
		expect(activateTool).toHaveBeenCalledWith("snapshot");
	});

	it("Should cancel the capture when the button is clicked during one", () => {
		// Arrange

		capturing.current = true;
		renderWithProviders(<PdfToolbar pinned />);

		// Act

		fireEvent.click(screen.getByRole("button", { name: "Cancel capture" }));

		// Assert

		expect(activateDefaultTool).toHaveBeenCalledOnce();
		expect(clear).not.toHaveBeenCalled();
	});
});
