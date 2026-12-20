import { findClozes } from "../../../../../components/Editor/plugins/ClozePlugin/clozeSyntax";

function clozes(text: string) {
	return findClozes(text).map(match => [
		text.slice(match.answerStart, match.answerEnd),
		match.hint ? text.slice(match.hint.start, match.hint.end) : null,
	]);
}

describe("findClozes", () => {
	it.each([
		["{{Paris}} is big", [["Paris", null]]],
		["{{Paris::city}} is big", [["Paris", "city"]]],
		["{{c12::Paris::city}}!", [["Paris", "city"]]],
		[
			"{{Rome}} and {{Paris}}",
			[
				["Rome", null],
				["Paris", null],
			],
		],
		["{{a{b}}} c", [["a{b}", null]]],
		["It costs $5 in {{France}}", [["France", null]]],
		[
			"$5 in {{1990}} and $9 in {{2020}}",
			[
				["1990", null],
				["2020", null],
			],
		],
		["{{open {{Paris}}", [["Paris", null]]],
		["{{Paris::}}", [["Paris", ""]]],
		["{{Paris::...}}", [["Paris", "..."]]],
		["{{std::vector::}}", [["std::vector", ""]]],
		[String.raw`\{\{name\}\} and {{Paris}}`, [["Paris", null]]],
		[String.raw`{{std\:\:vector}}`, [[String.raw`std\:\:vector`, null]]],
		[
			String.raw`{{\{\{Vec\:\:std\}\}}}`,
			[[String.raw`\{\{Vec\:\:std\}\}`, null]],
		],
		[String.raw`\\{{Paris}}`, [["Paris", null]]],
	])(
		"Should read each answer and hint when %s is written",
		(text, expected) => {
			// Act

			const actual = clozes(text);

			// Assert

			expect(actual).toEqual(expected);
		},
	);

	it.each(["{{}}", "{{ }}", "{{open", "$\\frac{{a}}{b}", "{{$x^{2}}"])(
		"Should find none when %s is written",
		text => {
			// Act

			const actual = findClozes(text);

			// Assert

			expect(actual).toEqual([]);
		},
	);
});
