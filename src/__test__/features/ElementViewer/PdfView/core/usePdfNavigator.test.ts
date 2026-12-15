import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StageCapability } from "@embedpdf/react/stage";
import { usePdfNavigator } from "../../../../../features/ElementViewer/PdfView/core/usePdfNavigator";

/** A stand-in for the Stage that records the jumps asked of it. */
function createFakeStage() {
	const goToPage = vi.fn();
	return { stage: { goToPage } as unknown as StageCapability, goToPage };
}

describe("usePdfNavigator", () => {
	it("Should go smoothly to the page's 0-based index when no behavior is given", () => {
		// Arrange

		const { stage, goToPage } = createFakeStage();
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() => result.current.goToPage(5));

		// Assert

		expect(goToPage).toHaveBeenCalledWith(4, { behavior: "smooth" });
	});

	it("Should pass the behavior on when one is given", () => {
		// Arrange

		const { stage, goToPage } = createFakeStage();
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() => result.current.goToPage(2, { behavior: "instant" }));

		// Assert

		expect(goToPage).toHaveBeenCalledWith(1, { behavior: "instant" });
	});

	it("Should land on the spot at the current zoom when a position is given", () => {
		// Arrange

		const goToPage = vi.fn();
		const zoom = { level: 1.5 };
		const stage = {
			goToPage,
			getViewpoint: () => ({ anchor: {}, zoom }),
		} as unknown as StageCapability;
		const position = { pageIndex: 2, fractionX: 0, fractionY: 0.4 };
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() =>
			result.current.goToPage(3, { behavior: "instant", position }),
		);

		// Assert

		expect(goToPage).toHaveBeenCalledWith(2, {
			behavior: "instant",
			viewpoint: { anchor: position, zoom },
		});
	});

	it("Should land the area's top part way down the view when a rect is given", () => {
		// Arrange

		const reveal = vi.fn();
		const stage = { reveal } as unknown as StageCapability;
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() =>
			result.current.goToPage(3, {
				rect: { x: 10, y: 20, width: 30, height: 4000 },
			}),
		);

		// Assert

		expect(reveal).toHaveBeenCalledWith(2, {
			rect: { x: 10, y: 20, width: 30, height: 0 },
			align: { y: 0.3 },
			behavior: "smooth",
			zoom: "keep",
		});
	});

	it("Should request the header to hide when jumping", () => {
		// Arrange

		const { stage } = createFakeStage();
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() => result.current.goToPage(5));

		// Assert

		expect(result.current.hideRequests).toBe(1);
	});

	it("Should request the header to hide when a jump made elsewhere is announced", () => {
		// Arrange

		const { stage, goToPage } = createFakeStage();
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() => result.current.announceJump());

		// Assert

		expect(result.current.hideRequests).toBe(1);
		expect(goToPage).not.toHaveBeenCalled();
	});
});
