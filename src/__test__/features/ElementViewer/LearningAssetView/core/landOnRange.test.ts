import { landOnRange } from "../../../../../features/ElementViewer/LearningAssetView/core/landOnRange";

describe("landOnRange", () => {
	it("Should scroll the range's start part way down the view when its container is far taller", () => {
		// Arrange

		const scrollElement = document.createElement("div");
		scrollElement.scrollTop = 1000;
		Object.defineProperty(scrollElement, "clientHeight", { value: 500 });
		scrollElement.getBoundingClientRect = () =>
			new DOMRect(0, 50, 800, 500);
		const scrollTo = vi.fn();
		scrollElement.scrollTo = scrollTo;
		const range = document.createRange();
		range.getBoundingClientRect = () => new DOMRect(0, 2050, 800, 3000);

		// Act

		landOnRange(range, scrollElement);

		// Assert

		expect(scrollTo).toHaveBeenCalledWith({
			top: 1000 + 2000 - 150,
			behavior: "instant",
		});
	});
});
