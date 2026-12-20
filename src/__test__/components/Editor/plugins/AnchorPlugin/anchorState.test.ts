import {
	htmlToLexicalJson,
	SerializedLexicalNodeTree,
} from "../../../../../components/Editor/lexicalJsonConversion";

function anchoredIn(json: string) {
	const found: { type: string; anchors: unknown }[] = [];
	const visit = (node: SerializedLexicalNodeTree) => {
		const state = node.$ as { anchors?: unknown } | undefined;
		if (state?.anchors)
			found.push({ type: node.type, anchors: state.anchors });
		node.children?.forEach(visit);
	};
	visit((JSON.parse(json) as { root: SerializedLexicalNodeTree }).root);
	return found;
}

describe("anchor import", () => {
	it("Should anchor the heading when its text is wrapped", () => {
		// Arrange

		const html =
			'<p>Intro</p><h2><amber-anchor data-anchor="methods">Methods</amber-anchor></h2>';

		// Act

		const actual = anchoredIn(htmlToLexicalJson(html));

		// Assert

		expect(actual).toEqual([{ type: "heading", anchors: ["methods"] }]);
	});

	it("Should anchor the paragraph when only an inline part of it is wrapped", () => {
		// Arrange

		const html =
			'<p>Text<sup><a href="#fn-1"><amber-anchor data-anchor="ref-1">1</amber-anchor></a></sup> and <b><amber-anchor data-anchor="ref-2">more</amber-anchor></b></p>';

		// Act

		const actual = anchoredIn(htmlToLexicalJson(html));

		// Assert

		expect(actual).toEqual([
			{ type: "paragraph", anchors: ["ref-1", "ref-2"] },
		]);
	});

	it("Should anchor the list item when its text is wrapped", () => {
		// Arrange

		const html =
			'<ol><li><amber-anchor data-anchor="fn:1">Note</amber-anchor></li></ol>';

		// Act

		const actual = anchoredIn(htmlToLexicalJson(html));

		// Assert

		expect(actual).toEqual([{ type: "listitem", anchors: ["fn:1"] }]);
	});

	it("Should keep the link's in-document URL when it points to an anchor", () => {
		// Arrange

		const html =
			'<p><a href="#methods">see</a></p><h2><amber-anchor data-anchor="methods">Methods</amber-anchor></h2>';

		// Act

		const json = htmlToLexicalJson(html);

		// Assert

		expect(json).toContain('"url":"#methods"');
	});

	it("Should save no anchors when nothing is wrapped", () => {
		// Arrange

		const html = "<p>Plain</p>";

		// Act

		const actual = htmlToLexicalJson(html);

		// Assert

		expect(actual).not.toContain('"$"');
	});
});
