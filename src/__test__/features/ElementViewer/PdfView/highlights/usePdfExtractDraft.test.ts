import { act, renderHook } from "@testing-library/react";
import { createExtractAction } from "../../../../../stores/elements/elementsActions";
import { usePdfExtractDraft } from "../../../../../features/ElementViewer/PdfView/highlights/usePdfExtractDraft";

const { addHighlights } = vi.hoisted(() => ({ addHighlights: vi.fn() }));
vi.mock("../../../../../hooks/useAppDispatch", () => ({
	default: () => (action: () => unknown) => action(),
}));
vi.mock(
	"../../../../../features/ElementViewer/PdfView/core/pdfCoreContext",
	() => ({
		usePdfCore: () => ({ learningAssetId: "paper" }),
	}),
);
vi.mock(
	"../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightsContext",
	() => ({
		usePdfHighlights: () => ({ addHighlights }),
	}),
);
vi.mock(
	"../../../../../features/ElementViewer/readPoint/readPointContext",
	() => ({
		useRecordExtractReadPoint: () => () => {},
	}),
);
vi.mock(import("../../../../../stores/elements/elementsActions"));

describe("usePdfExtractDraft", () => {
	it("Should retain ordered text and image pieces with separate source regions after a failed save", async () => {
		// Arrange
		const { result } = renderHook(usePdfExtractDraft);
		const create = vi.mocked(createExtractAction);
		create
			.mockReturnValueOnce(async () => false)
			.mockReturnValueOnce(async () => true);
		await act(() =>
			result.current.add(async () => ({
				html: "<p>Definition</p>",
				regions: [
					{
						pageIndex: 2,
						rect: { x: 4, y: 20, width: 30, height: 8 },
					},
				],
			})),
		);
		await act(() =>
			result.current.add(async () => ({
				html: '<img alt="Diagram" src="data:image/png;base64,AQID">',
				regions: [
					{
						pageIndex: 2,
						rect: { x: 5, y: 90, width: 40, height: 20 },
					},
				],
			})),
		);

		// Act
		await act(() => result.current.finish());
		const countAfterFailure = result.current.count;
		await act(() => result.current.finish());

		// Assert
		expect(countAfterFailure).toBe(2);
		expect(result.current.count).toBe(0);
		expect(create).toHaveBeenCalledTimes(2);
		const [dto] = create.mock.calls[1];
		const regions = dto.pdfRegions;
		expect(dto.content).toMatch(/Definition.*"type":"image"/);
		expect(regions).toMatchObject([
			{
				pageIndex: 2,
				rect: { origin: { y: 20 } },
				custom: { elementId: dto.id },
			},
			{
				pageIndex: 2,
				rect: { origin: { y: 90 } },
				custom: { elementId: dto.id },
			},
		]);
		expect(addHighlights).toHaveBeenCalledExactlyOnceWith(regions, true);
	});
});
