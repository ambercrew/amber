import { resultCountLabel } from "../../utils/resultCountLabel";

describe("resultCountLabel", () => {
	it.each([
		[3, 0, "3 results"],
		[1, 0, "1 result"],
		[3, 1, "1 of 3 selected"],
		[1, 1, "1 of 1 selected"],
		[2, 2, "All 2 selected"],
	])(
		"Should describe the count when there are %i results and %i selected",
		(count, selectedCount, expected) => {
			// Act

			const actual = resultCountLabel(count, selectedCount);

			// Assert

			expect(actual).toBe(expected);
		},
	);
});
