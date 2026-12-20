import { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { useIsCoarsePointer } from "../../../../../hooks/useIsCoarsePointer";
import PdfSelectionMenu from "../../../../../features/ElementViewer/PdfView/highlights/PdfSelectionMenu";

const { useSelectionMock, useSelectionStateMock } = vi.hoisted(() => ({
	useSelectionMock: vi.fn(),
	useSelectionStateMock: vi.fn(),
}));
vi.mock(import("../../../../../hooks/useIsCoarsePointer"), () => ({
	useIsCoarsePointer: vi.fn().mockReturnValue(false),
}));
// A page shown at its own size, so page and view coordinates are the same.
vi.mock("@embedpdf/react/stage", () => ({
	useStage: () => ({
		pageRectToViewport: (_page: unknown, rect: object) => rect,
		viewportToPage: (_page: unknown, point: object) => point,
	}),
}));
vi.mock("@embedpdf/react/selection", () => ({
	SelectionToken: "selection",
	useSelection: useSelectionMock,
	useSelectionState: useSelectionStateMock,
}));
// Reads the selection the way a subscription would, from the faked capability.
vi.mock("@embedpdf/react/runtime", () => ({
	useSelector: (_token: unknown, select: (capability: unknown) => unknown) =>
		select(useSelectionMock()),
}));
// Shows where it was asked to sit instead of projecting onto a page.
vi.mock("@embedpdf/react/anchored", () => ({
	useOptionalProjectorBinding: () => ({
		projector: {
			view: () => ({ x: 0, y: 0, width: 800, height: 1000 }),
			toScreen: (_page: unknown, rect: object) => rect,
		},
	}),
	Anchored: ({
		anchor,
		placement,
		children,
	}: {
		anchor: { bounds: { x: number } };
		placement: string;
		children: ReactNode;
	}) => (
		<div
			data-testid="anchored"
			data-placement={placement}
			data-x={anchor.bounds.x}>
			{children}
		</div>
	),
}));
vi.mock(
	"../../../../../features/ElementViewer/PdfView/highlights/PdfFloatingMenu",
	() => ({ default: () => <div data-testid="menu" /> }),
);
vi.mock(
	"../../../../../features/ElementViewer/readPoint/readPointContext",
	() => ({
		useRecordExtractReadPoint: () => vi.fn(),
	}),
);
vi.mock(
	"../../../../../features/ElementViewer/PdfView/core/pdfCoreContext",
	() => ({
		usePdfCore: () => ({ learningAssetId: "learningAsset-1" }),
	}),
);

const PAGE = { kind: "objectNumber", objectNumber: 7 };
const RANGE = {
	start: { page: PAGE, index: 0 },
	end: { page: PAGE, index: 5 },
};
const START_RECT = { x: 10, y: 500, width: 1, height: 10 };
const END_RECT = { x: 90, y: 520, width: 1, height: 10 };

function renderSelectionMenu({
	direction = "forward",
	settled = true,
	endRect = END_RECT,
}: {
	direction?: "forward" | "backward";
	settled?: boolean;
	endRect?: typeof END_RECT;
}) {
	useSelectionStateMock.mockImplementation(
		(select: (state: unknown) => unknown) =>
			select({
				hasSelection: true,
				isSelecting: !settled,
				range: RANGE,
			}),
	);
	useSelectionMock.mockReturnValue({
		getSnapshot: () => ({
			direction,
			start: { page: PAGE, rect: START_RECT },
			end: { page: PAGE, rect: endRect },
		}),
	});
	render(
		<PdfSelectionMenu
			container={document.body}
			onConfirmRemoval={vi.fn()}
		/>,
	);
}

describe("PdfSelectionMenu", () => {
	it("Should open below the selection's end when it was dragged forwards", () => {
		// Act

		renderSelectionMenu({ direction: "forward" });

		// Assert

		const anchored = screen.getByTestId("anchored");
		expect(anchored).toHaveAttribute("data-placement", "bottom");
		expect(anchored).toHaveAttribute("data-x", String(END_RECT.x));
	});

	it("Should open above the selection's start when it was dragged backwards", () => {
		// Act

		renderSelectionMenu({ direction: "backward" });

		// Assert

		const anchored = screen.getByTestId("anchored");
		expect(anchored).toHaveAttribute("data-placement", "top");
		expect(anchored).toHaveAttribute("data-x", String(START_RECT.x));
	});

	it("Should open above on touch when it was dragged forwards", () => {
		// Arrange

		vi.mocked(useIsCoarsePointer).mockReturnValueOnce(true);

		// Act

		renderSelectionMenu({ direction: "forward" });

		// Assert

		expect(screen.getByTestId("anchored")).toHaveAttribute(
			"data-placement",
			"top",
		);
	});

	it("Should open above when the menu wouldn't fit below once pieces are listed", () => {
		// Act

		renderSelectionMenu({ endRect: { ...END_RECT, y: 750 } });

		// Assert

		expect(screen.getByTestId("anchored")).toHaveAttribute(
			"data-placement",
			"top",
		);
	});

	it("Should not show the menu while the selection is still being dragged", () => {
		// Act

		renderSelectionMenu({ settled: false });

		// Assert

		expect(screen.queryByTestId("menu")).toBeNull();
	});
});
