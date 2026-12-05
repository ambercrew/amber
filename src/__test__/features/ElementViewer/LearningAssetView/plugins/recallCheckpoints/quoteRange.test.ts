import { describe, expect, it } from "vitest";
import {
	quoteBlock,
	quoteRange,
} from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/quoteRange";

function rootWith(html: string): HTMLElement {
	const root = document.createElement("div");
	root.innerHTML = html;
	document.body.replaceChildren(root);
	return root;
}

describe("quoteRange", () => {
	it("Should cover the quote when its case, spacing and quote marks differ", () => {
		// Arrange

		const root = rootWith(
			"<p>Intro.</p><p>He was his <b>own</b>  and “only” subject.</p>",
		);

		// Act

		const actual = quoteRange(
			root,
			root.children[1],
			'his own and "only" Subject',
		);

		// Assert

		expect(actual?.toString()).toBe("his own  and “only” subject");
	});

	it("Should cover the quote when it runs into the next block", () => {
		// Arrange

		const root = rootWith("<p>First ends here.</p><p>Second starts.</p>");

		// Act

		const actual = quoteRange(
			root,
			root.children[0],
			"ends here. Second starts",
		);

		// Assert

		expect(actual?.toString()).toBe("ends here.Second starts");
	});

	it("Should cover the quote when the AI wraps it in curly quote marks", () => {
		// Arrange

		const root = rootWith("<p>He served as his own and only subject.</p>");

		// Act

		const actual = quoteRange(
			root,
			root.children[0],
			"“He served as his own and only subject.”",
		);

		// Assert

		expect(actual?.toString()).toBe(
			"He served as his own and only subject",
		);
	});

	it("Should return null when the quote is only before the block", () => {
		// Arrange

		const root = rootWith("<p>The quoted words.</p><p>Something else.</p>");

		// Act

		const actual = quoteRange(root, root.children[1], "The quoted words");

		// Assert

		expect(actual).toBeNull();
	});
});

describe("quoteBlock", () => {
	it("Should find the quote's block when paragraphs were inserted above it", () => {
		// Arrange

		const root = rootWith(
			"<h2>Section</h2><p>New one.</p><p>New two.</p><p>The quoted sentence.</p>",
		);

		// Act

		const actual = quoteBlock(root, "The quoted sentence.", 1);

		// Assert

		expect(actual).toBe(3);
	});

	it("Should find the quote's block when paragraphs above its section were deleted", () => {
		// Arrange

		const root = rootWith("<h2>Section</h2><p>The quoted sentence.</p>");

		// Act

		const actual = quoteBlock(root, "The quoted sentence.", 3);

		// Assert

		expect(actual).toBe(1);
	});

	it("Should return null when the quote was edited away", () => {
		// Arrange

		const root = rootWith("<p>Something else entirely.</p>");

		// Act

		const actual = quoteBlock(root, "The quoted sentence.", 0);

		// Assert

		expect(actual).toBeNull();
	});
});
