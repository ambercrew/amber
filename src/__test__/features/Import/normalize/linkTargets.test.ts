import {
	markLinkTargets,
	rememberHeadingTargets,
	restoreHeadingIds,
} from "../../../../features/Import/normalize/linkTargets";

function parse(html: string): Document {
	return new DOMParser().parseFromString(html, "text/html");
}

describe("markLinkTargets", () => {
	it("Should wrap the target's content and keep the link in-document when it points to an id", () => {
		// Arrange

		const doc = parse(
			'<p><a href="#methods">see</a></p><h2 id="methods">Methods</h2>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.body.innerHTML).toBe(
			'<p><a href="#methods">see</a></p><h2 id="methods"><amber-anchor data-anchor="methods">Methods</amber-anchor></h2>',
		);
	});

	it("Should make a link in-document when it's the page's own URL with a fragment", () => {
		// Arrange

		const doc = parse(
			'<p><a href="https://example.com/post#intro">intro</a></p><p id="intro">Hi</p>',
		);

		// Act

		markLinkTargets(doc, "https://example.com/post");

		// Assert

		expect(doc.querySelector("a")?.getAttribute("href")).toBe("#intro");
	});

	it("Should leave the link alone when its target isn't in the page", () => {
		// Arrange

		const doc = parse('<p><a href="#missing">x</a></p>');

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.body.innerHTML).toBe('<p><a href="#missing">x</a></p>');
	});

	it("Should anchor the heading after an empty old-style named anchor when the link names it", () => {
		// Arrange

		const doc = parse(
			'<a href="#s1">go</a><a name="s1"></a><h2>Section</h2>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.querySelector("h2")?.innerHTML).toBe(
			'<amber-anchor data-anchor="s1">Section</amber-anchor>',
		);
	});

	it("Should anchor the first block of a page when the link points to its wrapper", () => {
		// Arrange

		const doc = parse(
			'<p><a href="#page-2">2</a></p><div class="page" id="page-2">\n<p>Second</p><p>More</p></div>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.querySelector("#page-2 p")?.innerHTML).toBe(
			'<amber-anchor data-anchor="page-2">Second</amber-anchor>',
		);
	});

	it("Should wrap only a list item's text when the item holds a nested list", () => {
		// Arrange

		const doc = parse(
			'<a href="#fn:1">1</a><ol><li id="fn:1">Note<ul><li>sub</li></ul></li></ol>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.getElementById("fn:1")?.innerHTML).toBe(
			'<amber-anchor data-anchor="fn:1">Note</amber-anchor><ul><li>sub</li></ul>',
		);
	});

	it("Should anchor what follows the parent when an empty target ends it", () => {
		// Arrange

		const doc = parse(
			'<a href="#x">go</a><div><p>Intro</p><a id="x"></a></div><h2>Next</h2>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.querySelector("h2")?.innerHTML).toBe(
			'<amber-anchor data-anchor="x">Next</amber-anchor>',
		);
		expect(doc.querySelector("div p")?.innerHTML).toBe("Intro");
	});

	it("Should anchor the heading when an empty target starts it", () => {
		// Arrange

		const doc = parse('<a href="#x">go</a><h2><a id="x"></a>Title</h2>');

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.querySelector("h2 amber-anchor")?.textContent).toBe("Title");
	});

	it("Should anchor an image-only figure itself when the link points to it", () => {
		// Arrange

		const doc = parse(
			'<a href="#f">fig</a><figure id="f"><img src="a.png"></figure><p>After</p>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		expect(doc.getElementById("f")?.innerHTML).toBe(
			'<amber-anchor data-anchor="f"><img src="a.png"></amber-anchor>',
		);
		expect(doc.querySelector("p")?.innerHTML).toBe("After");
	});

	it("Should point both links at one anchor when two ids lead to the same content", () => {
		// Arrange

		const doc = parse(
			'<a href="#a">1</a><a href="#b">2</a><section id="a"><h2 id="b">Title</h2></section>',
		);

		// Act

		markLinkTargets(doc, null);

		// Assert

		const hrefs = Array.from(doc.querySelectorAll("a")).map(a =>
			a.getAttribute("href"),
		);
		expect(hrefs).toEqual(["#a", "#a"]);
		expect(doc.querySelectorAll("amber-anchor")).toHaveLength(1);
	});
});

describe("restoreHeadingIds", () => {
	it("Should give the cleaned article's heading its id back when its text matches a linked heading", () => {
		// Arrange

		const raw = parse(
			'<nav><a href="#how-it-works">How</a></nav><h2 id="how-it-works">How it works <a class="anchor" href="#how-it-works">#</a></h2>',
		);
		const targets = rememberHeadingTargets(raw, "https://example.com/post");

		// Act

		const actual = restoreHeadingIds(
			"<h2>How it works</h2><p>Body</p>",
			targets,
		);

		// Assert

		expect(actual).toBe(
			'<h2 id="how-it-works">How it works</h2><p>Body</p>',
		);
	});

	it("Should give the id to the linked heading when an earlier heading has the same text", () => {
		// Arrange

		const raw = parse(
			'<a href="#notes-2">notes</a><h2>Notes</h2><h2 id="notes-2">Notes</h2>',
		);
		const targets = rememberHeadingTargets(raw, "https://example.com/post");

		// Act

		const actual = restoreHeadingIds(
			"<h2>Notes</h2><p>a</p><h2>Notes</h2>",
			targets,
		);

		// Assert

		expect(actual).toBe(
			'<h2>Notes</h2><p>a</p><h2 id="notes-2">Notes</h2>',
		);
	});

	it("Should leave headings without a link alone when no link points to them", () => {
		// Arrange

		const raw = parse('<h2 id="lonely">Lonely</h2>');
		const targets = rememberHeadingTargets(raw, "https://example.com/post");

		// Act

		const actual = restoreHeadingIds("<h2>Lonely</h2>", targets);

		// Assert

		expect(actual).toBe("<h2>Lonely</h2>");
	});
});
