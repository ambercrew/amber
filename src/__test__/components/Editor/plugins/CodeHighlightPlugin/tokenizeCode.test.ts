import {
	codeThemeFor,
	loadLanguageOnce,
	loadThemeOnce,
} from "../../../../../components/Editor/plugins/CodeHighlightPlugin/codeLoads";
import { tokenizeCode } from "../../../../../components/Editor/plugins/CodeHighlightPlugin/tokenizeCode";

describe("tokenizeCode", () => {
	it("Should color the tokens and keep the text when the language is loaded", async () => {
		// Arrange

		const theme = codeThemeFor("light");
		const text = 'const a = "<b>";\n\treturn a;';
		await Promise.all([loadThemeOnce(theme), loadLanguageOnce("rust")]);

		// Act

		const actual = tokenizeCode(text, "rust", theme);

		// Assert

		const colors = new Set(actual.tokens.map(({ style }) => style));
		expect(actual.tokens.map(token => token.text).join("")).toBe(text);
		expect(colors.size).toBeGreaterThan(2);
		expect(actual.style).toContain("color:");
	});
});
