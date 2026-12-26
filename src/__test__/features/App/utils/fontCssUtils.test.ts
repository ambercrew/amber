import { fontToCssFamily } from "../../../../features/App/utils/fontCssUtils";

describe("fontToCssFamily", () => {
	it("Should return null when font is systemDefault", () => {
		// Arrange

		const font = { type: "systemDefault" as const };

		// Act

		const actual = fontToCssFamily(font, "Roboto, sans-serif");

		// Assert

		expect(actual).toBeNull();
	});

	it("Should return the quoted font followed by the fallback when font is named", () => {
		// Arrange

		const font = { type: "named" as const, value: "Arial" };

		// Act

		const actual = fontToCssFamily(font, "Roboto, sans-serif");

		// Assert

		expect(actual).toBe('"Arial", Roboto, sans-serif');
	});
});
