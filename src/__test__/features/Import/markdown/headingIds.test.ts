import { addHeadingIds } from "../../../../features/Import/markdown/headingIds";
import { extractMarkdown } from "../../../../features/Import/markdown/extract";
import { normalize } from "../../../../features/Import/normalize";

describe("addHeadingIds", () => {
	it("Should give a heading GitHub's slug when it has no id", () => {
		// Arrange

		const html = "<h2>Setup <em>Guide</em>: Step 1!</h2>";

		// Act

		const actual = addHeadingIds(html);

		// Assert

		expect(actual).toBe(
			'<h2 id="setup-guide-step-1">Setup <em>Guide</em>: Step 1!</h2>',
		);
	});

	it("Should number repeated headings when their text is the same", () => {
		// Arrange

		const html = "<h2>Notes</h2><h2>Notes</h2><h2>Notes</h2>";

		// Act

		const actual = addHeadingIds(html);

		// Assert

		expect(actual).toBe(
			'<h2 id="notes">Notes</h2><h2 id="notes-1">Notes</h2><h2 id="notes-2">Notes</h2>',
		);
	});

	it("Should keep a heading's id and not reuse it when the Markdown's HTML set one", () => {
		// Arrange

		const html = '<h2 id="intro">Start</h2><h2>Intro</h2>';

		// Act

		const actual = addHeadingIds(html);

		// Assert

		expect(actual).toBe(
			'<h2 id="intro">Start</h2><h2 id="intro-1">Intro</h2>',
		);
	});

	it("Should keep letters outside ASCII when the heading has them", () => {
		// Arrange

		const html = "<h2>Über Größe</h2>";

		// Act

		const actual = addHeadingIds(html);

		// Assert

		expect(actual).toBe('<h2 id="über-größe">Über Größe</h2>');
	});

	it("Should keep a Markdown link to a heading in-document when imported", async () => {
		// Arrange

		const { html } = extractMarkdown(
			"[Jump](#setup-guide)\n\n## Setup Guide\n\nText.",
		);

		// Act

		const actual = await normalize(html, { baseUrl: null });

		// Assert

		expect(actual).toContain('<a href="#setup-guide">Jump</a>');
		expect(actual).toContain(
			'<h2><amber-anchor data-anchor="setup-guide">Setup Guide</amber-anchor></h2>',
		);
	});
});
