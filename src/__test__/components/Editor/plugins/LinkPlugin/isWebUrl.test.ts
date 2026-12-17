import { isWebUrl } from "../../../../../components/Editor/plugins/LinkPlugin/isWebUrl";

describe("isWebUrl", () => {
	it.each([
		["https://example.com/a?b=c#d", true],
		["http://localhost:3000", true],
		["see https://example.com", false],
		["https://example.com and more", false],
		["example.com", false],
		["ftp://example.com", false],
		["", false],
	])(
		"Should tell whether it is one web URL when given %j",
		(text, expected) => {
			// Arrange & Act

			const actual = isWebUrl(text);

			// Assert

			expect(actual).toBe(expected);
		},
	);
});
