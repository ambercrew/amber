import { describe, expect, it, vi } from "vitest";
import { revealRange } from "../../../../../features/ElementViewer/LearningAssetView/core/revealRange";

/** A 600px-tall scroller at the window's top, with a 60px header and a 40px footer. */
function fakeScroller() {
	const element = document.createElement("div");
	element.style.scrollPaddingTop = "60px";
	element.style.scrollPaddingBottom = "40px";
	element.getBoundingClientRect = () => ({ top: 0, bottom: 600 }) as DOMRect;
	const scrollBy = vi.fn();
	element.scrollBy = scrollBy;
	return { scroller: element, scrollBy };
}

describe("revealRange", () => {
	it("Should not scroll when the range is already visible", () => {
		// Arrange

		const { scroller, scrollBy } = fakeScroller();

		// Act

		revealRange(scroller, 100, 400);

		// Assert

		expect(scrollBy).not.toHaveBeenCalled();
	});

	it("Should scroll down just enough when the range ends below the footer", () => {
		// Arrange

		const { scroller, scrollBy } = fakeScroller();

		// Act

		revealRange(scroller, 300, 700);

		// Assert

		expect(scrollBy).toHaveBeenCalledWith({
			top: 700 - (600 - 40 - 16),
			behavior: "smooth",
		});
	});

	it("Should scroll up to below the header when the range starts above it", () => {
		// Arrange

		const { scroller, scrollBy } = fakeScroller();

		// Act

		revealRange(scroller, 20, 200);

		// Assert

		expect(scrollBy).toHaveBeenCalledWith({
			top: 20 - (60 + 16),
			behavior: "smooth",
		});
	});

	it("Should bring the range's top to the top when the range is too tall to show", () => {
		// Arrange

		const { scroller, scrollBy } = fakeScroller();

		// Act

		revealRange(scroller, 300, 1200);

		// Assert

		expect(scrollBy).toHaveBeenCalledWith({
			top: 300 - (60 + 16),
			behavior: "smooth",
		});
	});
});
