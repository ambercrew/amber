import { act, renderHook } from "@testing-library/react";
import { Virtualizer } from "@tanstack/react-virtual";
import { useFastScroll } from "../../hooks/useFastScroll";

const VIEWPORT_HEIGHT = 500;

function renderFastScroll() {
	const element = document.createElement("div");
	const onOffset = vi.fn();
	const { result } = renderHook(() => useFastScroll<HTMLDivElement>());
	result.current.observeElementOffset(
		{
			scrollElement: element,
			targetWindow: window,
			scrollRect: { width: 300, height: VIEWPORT_HEIGHT },
			options: { isScrollingResetDelay: 150 },
		} as unknown as Virtualizer<HTMLElement, HTMLDivElement>,
		onOffset,
	);

	function scrollBy(distance: number) {
		act(() => {
			element.scrollTop += distance;
			element.dispatchEvent(new Event("scroll"));
		});
	}
	return { result, onOffset, scrollBy };
}

function wait(ms: number) {
	act(() => {
		vi.advanceTimersByTime(ms);
	});
}

describe("useFastScroll", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("Should be fast when several steps in a row pass more than the viewport", () => {
		// Arrange

		const { result, onOffset, scrollBy } = renderFastScroll();

		// Act

		scrollBy(VIEWPORT_HEIGHT * 2);
		wait(16);
		scrollBy(VIEWPORT_HEIGHT * 2);

		// Assert

		expect(result.current.fastScrolling).toBe(true);
		expect(onOffset).toHaveBeenLastCalledWith(VIEWPORT_HEIGHT * 4, true);
	});

	it("Should not be fast when only a single step passes more than the viewport", () => {
		// Arrange

		const { result, scrollBy } = renderFastScroll();

		// Act

		scrollBy(VIEWPORT_HEIGHT * 2);
		wait(16);
		scrollBy(50);

		// Assert

		expect(result.current.fastScrolling).toBe(false);
	});

	it("Should not be fast when the steps stay within the viewport", () => {
		// Arrange

		const { result, onOffset, scrollBy } = renderFastScroll();

		// Act

		scrollBy(VIEWPORT_HEIGHT - 1);
		wait(16);
		scrollBy(VIEWPORT_HEIGHT - 1);

		// Assert

		expect(result.current.fastScrolling).toBe(false);
		expect(onOffset).toHaveBeenCalledTimes(2);
	});

	it("Should stop being fast when the scrolling slows down", () => {
		// Arrange

		const { result, scrollBy } = renderFastScroll();
		scrollBy(VIEWPORT_HEIGHT * 2);
		wait(16);
		scrollBy(VIEWPORT_HEIGHT * 2);

		// Act

		wait(60);
		scrollBy(20);
		wait(60);

		// Assert

		expect(result.current.fastScrolling).toBe(false);
	});
});
