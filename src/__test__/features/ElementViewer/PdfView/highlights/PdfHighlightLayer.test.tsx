import { render, screen } from "@testing-library/react";
import PdfHighlightLayer from "../../../../../features/ElementViewer/PdfView/highlights/PdfHighlightLayer";
import { buildHighlightAnnotations } from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightAnnotations";
import {
	groupHighlightsByPage,
	PdfHighlightsContext,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightsContext";

const SCALE = 2;
const { toPixels } = vi.hoisted(() => ({ toPixels: vi.fn() }));

vi.mock("@embedpdf/react/runtime", () => ({
	// Page 1 at 2 px per point, as the Stage's page context would give it.
	usePage: () => ({
		pageIndex: 1,
		transform: {
			toPixels,
		},
	}),
}));

function renderLayer(
	elementType: "extract" | "card",
	pageIndex = 1,
	rect = { x: 5, y: 10, width: 20, height: 4 },
	draftRects?: (typeof rect)[],
) {
	const highlights = buildHighlightAnnotations(
		[{ pageIndex, rect }],
		"element-1",
		elementType,
		"#FFCD45",
	);
	render(
		<PdfHighlightsContext
			value={{
				highlights,
				highlightsByPage: groupHighlightsByPage(highlights),
				addHighlights: vi.fn(),
				removeHighlights: vi.fn(),
			}}>
			<PdfHighlightLayer draftRects={draftRects} />
		</PdfHighlightsContext>,
	);
}

describe("PdfHighlightLayer", () => {
	beforeEach(() => {
		toPixels.mockImplementation(({ x, y }: { x: number; y: number }) => ({
			x: x * SCALE,
			y: y * SCALE,
		}));
	});
	it.each([
		[90, 372, 10, 8, 40],
		[180, 150, 372, 40, 8],
		[270, 20, 150, 8, 40],
	])(
		"Should draw saved and draft highlights with positive bounds when rotated %i degrees",
		(rotation, left, top, width, height) => {
			// Arrange
			toPixels.mockImplementation(({ x, y }: { x: number; y: number }) =>
				rotation === 90
					? { x: (200 - y) * SCALE, y: x * SCALE }
					: rotation === 180
						? { x: (100 - x) * SCALE, y: (200 - y) * SCALE }
						: { x: y * SCALE, y: (100 - x) * SCALE },
			);
			const rect = { x: 5, y: 10, width: 20, height: 4 };
			// Act
			renderLayer("extract", 1, rect, [rect]);
			// Assert
			const segments = screen.getAllByTestId("pdf-highlight-segment");
			expect(segments).toHaveLength(2);
			for (const segment of segments)
				expect(segment).toHaveStyle({
					left: `${left}px`,
					top: `${top}px`,
					width: `${width}px`,
					height: `${height}px`,
				});
		},
	);
	it("Should draw an extract highlight in the editor's yellow when it belongs to an extract", () => {
		// Act

		renderLayer("extract");

		// Assert

		expect(
			screen.getByTestId("pdf-highlight-segment").style.background,
		).toContain("--mantine-color-yellow-4");
	});

	it("Should draw a cloze highlight in the editor's blue when it belongs to a card", () => {
		// Act

		renderLayer("card");

		// Assert

		expect(
			screen.getByTestId("pdf-highlight-segment").style.background,
		).toContain("--mantine-color-blue-4");
	});

	it("Should draw a translucent tint when a highlight is drawn", () => {
		// Act

		renderLayer("extract");

		// Assert

		expect(
			screen.getByTestId("pdf-highlight-segment").style.background,
		).toContain("45%, transparent");
	});

	it("Should scale the segment from page points when the page is zoomed", () => {
		// Act

		renderLayer("extract");

		// Assert

		expect(screen.getByTestId("pdf-highlight-segment")).toHaveStyle({
			left: "10px",
			top: "20px",
			width: "40px",
			height: "8px",
		});
	});

	it("Should draw nothing when the highlights are on other pages", () => {
		// Act

		renderLayer("extract", 0);

		// Assert

		expect(screen.queryByTestId("pdf-highlight-segment")).toBeNull();
	});
});
