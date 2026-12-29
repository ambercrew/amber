import { daysBetween, localToday, startOfLocalDay } from "../../utils/localDay";

describe("localToday", () => {
	it("Should return the local day when it's just before midnight", () => {
		// Arrange

		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 0, 1, 23, 59));

		// Act

		const actual = localToday();

		// Assert

		expect(actual).toBe("2026-01-01");
		vi.useRealTimers();
	});
});

describe("startOfLocalDay", () => {
	it("Should return local midnight when given a time that day", () => {
		// Arrange & Act

		const actual = startOfLocalDay(new Date(2026, 5, 5, 15, 30));

		// Assert

		expect(actual).toEqual(new Date(2026, 5, 5));
	});
});

describe("daysBetween", () => {
	it.each([
		["a minute apart across midnight", [1, 23, 59], [2, 0, 0], 1],
		["the same day", [1, 0, 0], [1, 23, 59], 0],
		["an earlier day", [3, 1, 0], [1, 23, 0], -2],
	])("Should count calendar days when given %s", (_, from, to, expected) => {
		// Arrange

		const [start, end] = [from, to].map(
			([day, hour, minute]) => new Date(2026, 5, day, hour, minute),
		);

		// Act

		const actual = daysBetween(start, end);

		// Assert

		expect(actual).toBe(expected);
	});

	it("Should count every day of a year when the clocks change in it", () => {
		// Arrange

		const start = new Date(2026, 0, 1);
		const days = Array.from({ length: 365 }, (_, index) => index);

		// Act

		const actual = days.map(day =>
			daysBetween(start, new Date(2026, 0, 1 + day)),
		);

		// Assert

		expect(actual).toEqual(days);
	});

	it("Should count a day when the clocks skip its midnight", () => {
		// Arrange

		// In the tests' timezone (`vite.config.ts`) this day starts at 01:00.
		const start = new Date(2026, 3, 24, 12);

		// Act

		const actual = daysBetween(start, new Date(2026, 3, 25, 12));

		// Assert

		expect(startOfLocalDay(start).getHours()).toBe(1);
		expect(actual).toBe(1);
	});
});
