import { formatDate, formatDateTime } from "../../utils/formatDate";

describe("formatDate", () => {
	it("Should name the month when given a date", () => {
		// Arrange

		const date = new Date(2026, 5, 5, 12, 23);

		// Act

		const actual = formatDate(date);

		// Assert

		expect(actual).toBe("Jun 5, 2026");
	});

	it("Should keep the local day when the date has no time", () => {
		// Arrange & Act

		const actual = formatDate("2026-06-05");

		// Assert

		expect(actual).toBe("Jun 5, 2026");
	});
});

describe("formatDateTime", () => {
	it("Should add the time without seconds when given a picker's value", () => {
		// Arrange & Act

		const actual = formatDateTime("2026-06-05 15:04:09");

		// Assert

		expect(actual).toMatch(/^Jun 5, 2026, 3:04\sPM$/);
	});
});
