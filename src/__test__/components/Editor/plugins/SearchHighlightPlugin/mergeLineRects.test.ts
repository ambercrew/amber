import { mergeLineRects } from "../../../../../components/Editor/plugins/SearchHighlightPlugin/mergeLineRects";

describe("mergeLineRects", () => {
	it("Should join touching rects into one when they share a line", () => {
		// Arrange

		const rects = [
			{ top: 0, left: 0, right: 50, bottom: 20 },
			{ top: 1, left: 50, right: 90, bottom: 19 },
		];

		// Act

		const actual = mergeLineRects(rects);

		// Assert

		expect(actual).toEqual([{ top: 0, left: 0, right: 90, bottom: 20 }]);
	});

	it("Should absorb an element's own rect when it overlaps its text's", () => {
		// Arrange

		const rects = [
			{ top: 0, left: 10, right: 40, bottom: 20 },
			{ top: 0, left: 10, right: 41, bottom: 21 },
		];

		// Act

		const actual = mergeLineRects(rects);

		// Assert

		expect(actual).toEqual([{ top: 0, left: 10, right: 41, bottom: 21 }]);
	});

	it("Should keep one rect per line when the range wraps", () => {
		// Arrange

		const rects = [
			{ top: 30, left: 0, right: 40, bottom: 50 },
			{ top: 0, left: 60, right: 200, bottom: 20 },
		];

		// Act

		const actual = mergeLineRects(rects);

		// Assert

		expect(actual).toEqual([
			{ top: 0, left: 60, right: 200, bottom: 20 },
			{ top: 30, left: 0, right: 40, bottom: 50 },
		]);
	});

	it("Should keep rects apart when they are far apart on a line", () => {
		// Arrange

		const rects = [
			{ top: 0, left: 0, right: 20, bottom: 20 },
			{ top: 0, left: 100, right: 120, bottom: 20 },
		];

		// Act

		const actual = mergeLineRects(rects);

		// Assert

		expect(actual).toHaveLength(2);
	});
});
