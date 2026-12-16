import { createElement, ReactNode } from "react";
import { AppLayoutContext } from "../../../../../components/AppLayout/appLayoutContext";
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
		const anchor = { pageIndex: 2, fractionX: 0, fractionY: 0.4 };
		const position = { ...anchor, currentPageIndex: 2 };
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() =>
			result.current.goToPage(3, { behavior: "instant", position }),
		);

		// Assert

		expect(goToPage).toHaveBeenCalledWith(2, {
			behavior: "instant",
			viewpoint: { anchor, zoom },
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

		expect(result.current.arrival).toEqual({ headerShown: false });
	});

	it("Should request the header to hide when a jump made elsewhere is announced", () => {
		// Arrange

		const { stage, goToPage } = createFakeStage();
		const { result } = renderHook(() => usePdfNavigator(stage));

		// Act

		act(() => result.current.announceJump());

		// Assert

		expect(result.current.arrival).toEqual({ headerShown: false });
		expect(goToPage).not.toHaveBeenCalled();
	});

	describe("opening", () => {
		const zoom = { level: 2 };

		/** A Stage whose pages are 560 px tall on screen, under a 56 px header. */
		function renderOpening() {
			const goToPage = vi.fn();
			const stage = {
				goToPage,
				getViewpoint: () => ({ anchor: {}, zoom }),
				getPageBox: () => ({ height: 280 }),
				getZoomLevel: () => 2,
			} as unknown as StageCapability;
			const mainScrollElement = document.createElement("div");
			mainScrollElement.style.scrollPaddingTop = "56px";
			const { result } = renderHook(() => usePdfNavigator(stage), {
				wrapper: ({ children }: { children: ReactNode }) =>
					createElement(
						AppLayoutContext,
						{
							value: {
								mainScrollElement,
								visibleAreaElement: null,
							},
						},
						children,
					),
			});
			return { result, goToPage };
		}

		it("Should land the page below the header and keep it shown when opening at a page", () => {
			// Arrange

			const { result, goToPage } = renderOpening();

			// Act

			act(() =>
				result.current.goToPage(3, {
					behavior: "instant",
					opening: true,
				}),
			);

			// Assert

			expect(goToPage).toHaveBeenCalledWith(2, {
				behavior: "instant",
				viewpoint: {
					anchor: { pageIndex: 2, fractionX: 0, fractionY: -0.1 },
					zoom,
				},
			});
			expect(result.current.arrival).toEqual({ headerShown: true });
		});

		it("Should land exactly where the reader left when the header was already shown", () => {
			// Arrange

			const { result, goToPage } = renderOpening();
			const position = { pageIndex: 2, fractionX: 0, fractionY: 0.4 };

			// Act

			act(() =>
				result.current.goToPage(3, {
					behavior: "instant",
					opening: true,
					position: {
						...position,
						currentPageIndex: 2,
						headerHidden: false,
					},
				}),
			);

			// Assert

			expect(goToPage).toHaveBeenCalledWith(2, {
				behavior: "instant",
				viewpoint: { anchor: position, zoom },
			});
		});

		it("Should go to the page being read when the position's top is on the page before", () => {
			// Arrange

			const { result, goToPage } = renderOpening();
			const anchor = { pageIndex: 8, fractionX: 0, fractionY: 0.95 };

			// Act

			act(() =>
				result.current.goToPage(10, {
					behavior: "instant",
					opening: true,
					position: {
						...anchor,
						currentPageIndex: 9,
						headerHidden: false,
					},
				}),
			);

			// Assert

			expect(goToPage).toHaveBeenCalledWith(9, {
				behavior: "instant",
				viewpoint: { anchor, zoom },
			});
		});
	});
});
