import {
	loadDaysAhead,
	saveDaysAhead,
} from "../../../stores/study/daysAheadStorage";

describe("daysAheadStorage", () => {
	beforeEach(() => window.localStorage.clear());

	it("Should load the saved days when some were saved", () => {
		// Arrange

		saveDaysAhead(3);

		// Act

		const actual = loadDaysAhead();

		// Assert

		expect(actual).toBe(3);
	});

	it("Should load none when the saved days were cleared", () => {
		// Arrange

		saveDaysAhead(3);
		saveDaysAhead(null);

		// Act

		const actual = loadDaysAhead();

		// Assert

		expect(actual).toBeNull();
	});

	it.each([["soon"], ["-1"], ["1.5"], ["0"]])(
		"Should load none when the stored value is %s",
		stored => {
			// Arrange

			window.localStorage.setItem("study.daysAhead", stored);

			// Act

			const actual = loadDaysAhead();

			// Assert

			expect(actual).toBeNull();
		},
	);
});
