import { StrictMode } from "react";
import { MantineProvider } from "@mantine/core";
import { act, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import PdfSourceReveal from "../../../../../features/ElementViewer/PdfView/highlights/PdfSourceReveal";
import {
	PdfCoreContext,
	PdfCoreValue,
} from "../../../../../features/ElementViewer/PdfView/core/pdfCoreContext";
import {
	PdfHighlightsContext,
	PdfHighlightsValue,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightsContext";
import { PdfHighlightAnnotation } from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightAnnotations";
import { spotNavigationState } from "../../../../../types/elements/spotNavigationState";

function renderReveal(highlights: PdfHighlightAnnotation[]) {
	const goToPage = vi.fn();
	render(
		<MantineProvider>
			<MemoryRouter
				initialEntries={[
					{ pathname: "/", state: spotNavigationState("card-1") },
				]}>
				<PdfCoreContext
					value={
						{
							layoutReady: true,
							goToPage,
						} as unknown as PdfCoreValue
					}>
					<PdfHighlightsContext
						value={{ highlights } as unknown as PdfHighlightsValue}>
						<PdfSourceReveal />
					</PdfHighlightsContext>
				</PdfCoreContext>
			</MemoryRouter>
		</MantineProvider>,
	);
	return goToPage;
}

function rectAt(y: number) {
	return { origin: { x: 0, y }, size: { width: 10, height: 10 } };
}

describe("PdfSourceReveal", () => {
	it("Should go to the highlight's page a frame after the layout is ready when it opens at a highlight", async () => {
		// Arrange

		const goToPage = vi.fn();
		const highlights = [
			{
				pageIndex: 4,
				rect: {
					origin: { x: 25, y: 450 },
					size: { width: 80, height: 60 },
				},
				custom: { elementId: "card-1" },
			},
			{ pageIndex: 1, custom: { elementId: "other" } },
		] as PdfHighlightAnnotation[];
		render(
			<StrictMode>
				<MemoryRouter
					initialEntries={[
						{ pathname: "/", state: spotNavigationState("card-1") },
					]}>
					<PdfCoreContext
						value={
							{
								layoutReady: true,
								goToPage,
							} as unknown as PdfCoreValue
						}>
						<PdfHighlightsContext
							value={
								{ highlights } as unknown as PdfHighlightsValue
							}>
							<PdfSourceReveal />
						</PdfHighlightsContext>
					</PdfCoreContext>
				</MemoryRouter>
			</StrictMode>,
		);
		const calledBeforeFrame = goToPage.mock.calls.length;

		// Act

		await act(() => new Promise(requestAnimationFrame));

		// Assert

		expect(calledBeforeFrame).toBe(0);
		expect(goToPage).toHaveBeenCalledTimes(1);
		expect(goToPage).toHaveBeenCalledWith(5, {
			rect: { x: 25, y: 450, width: 80, height: 60 },
		});
	});

	it("Should go to the earliest highlight in reading order when they're stored out of order", async () => {
		// Arrange

		const highlights = [
			{ pageIndex: 6, rect: rectAt(0), custom: { elementId: "card-1" } },
			{
				pageIndex: 2,
				rect: rectAt(300),
				custom: { elementId: "card-1" },
			},
			{
				pageIndex: 2,
				rect: rectAt(100),
				custom: { elementId: "card-1" },
			},
		] as PdfHighlightAnnotation[];
		const goToPage = renderReveal(highlights);

		// Act

		await act(() => new Promise(requestAnimationFrame));

		// Assert

		expect(goToPage).toHaveBeenCalledWith(3, {
			rect: { x: 0, y: 100, width: 10, height: 10 },
		});
	});

	it("Should go to the highlight's page when its stored highlight has no rect", async () => {
		// Arrange

		const highlights = [
			{ pageIndex: 4, custom: { elementId: "card-1" } },
		] as PdfHighlightAnnotation[];
		const goToPage = renderReveal(highlights);

		// Act

		await act(() => new Promise(requestAnimationFrame));

		// Assert

		expect(goToPage).toHaveBeenCalledWith(5, undefined);
	});
});
