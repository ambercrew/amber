import { CreateCardDto } from "../../../../../types/elements/createCardDto";
import {
	buildClozeCardDto,
	buildExtractDto,
	clozeTextToHtml,
	selectedTextToHtml,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfFloatingMenuContent";
import { type SerializedLexicalNodeTree } from "../../../../../components/Editor/lexicalJsonConversion";
import { CreateMetaDto } from "../../../../../types/elements/createMetaDto";
import { ElementId } from "../../../../../types/elements/elementId";
import { escapeHtml } from "../../../../../utils/escapeHtml";

const PARENT: ElementId = { type: "learningAsset", id: "learningAsset-1" };

const META: CreateMetaDto = {
	name: null,
	parent: PARENT,
	origin: { type: "inherited" },
};

function parseRoot(json: string): SerializedLexicalNodeTree {
	return (JSON.parse(json) as { root: SerializedLexicalNodeTree }).root;
}
function collectText(node: SerializedLexicalNodeTree): string {
	if (typeof node.text === "string") return node.text;
	return (node.children ?? []).map(collectText).join("");
}

describe("escapeHtml", () => {
	it("Should escape HTML-significant characters when given raw text", () => {
		// Arrange

		const text = `<script>alert("hi") & 'bye'</script>`;

		// Act

		const actual = escapeHtml(text);

		// Assert

		expect(actual).not.toContain("<script>");
		expect(actual).toContain("&lt;script&gt;");
		expect(actual).toContain("&amp;");
	});

	it("Should escape quotes when given text destined for an attribute value", () => {
		// Arrange

		const text = `he called it "cloze" 'twice'`;

		// Act

		const actual = escapeHtml(text);

		// Assert

		expect(actual).toBe("he called it &quot;cloze&quot; &#39;twice&#39;");
	});
});

function clozeTextOf({ content }: CreateCardDto) {
	if (content.type !== "cloze") throw new Error("Expected a cloze");
	return parseRoot(content.text);
}

describe("selectedTextToHtml", () => {
	it("Should wrap each non-blank page in its own paragraph", () => {
		// Arrange

		const pages = ["First page text", "Second page text"];

		// Act

		const html = selectedTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>First page text</p><p>Second page text</p>");
	});

	it("Should drop blank or whitespace-only pages", () => {
		// Arrange

		const pages = ["Some text", "   ", ""];

		// Act

		const html = selectedTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>Some text</p>");
	});

	it("Should escape HTML-significant characters in the page text", () => {
		// Arrange

		const pages = ["<b>Bold</b> & bold"];

		// Act

		const html = selectedTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>&lt;b&gt;Bold&lt;/b&gt; &amp; bold</p>");
	});
});

describe("clozeTextToHtml", () => {
	it("Should hide the selected part of the page text", () => {
		// Arrange

		const pages = [
			{ before: "Before ", hidden: "Selected", after: " After" },
		];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>Before {{Selected}} After</p>");
	});

	it("Should escape braces and :: when the selection is written in braces", () => {
		// Arrange

		const pages = [{ before: "Use ", hidden: "{{Vec::std}}", after: "" }];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toBe(String.raw`<p>Use {{\{\{Vec\:\:std\}\}}}</p>`);
	});

	it("Should show the page's plain text when nothing on it is selected", () => {
		// Arrange

		const pages = [{ before: "Some page ", hidden: " ", after: "content" }];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>Some page  content</p>");
	});

	it("Should build one paragraph per page for a multi-page selection", () => {
		// Arrange

		const pages = [
			{ before: "Page one ", hidden: "Selected1", after: "" },
			{ before: "", hidden: "Selected2", after: " text" },
		];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toMatch(/^<p>.*<\/p><p>.*<\/p>$/);
		expect(html).toContain("{{Selected1}}");
		expect(html).toContain("{{Selected2}}");
	});

	it("Should escape HTML-significant characters surrounding the hidden text", () => {
		// Arrange

		const pages = [
			{ before: "<b>Before</b> ", hidden: "Selected", after: " & after" },
		];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toContain("&lt;b&gt;Before&lt;/b&gt;");
		expect(html).toContain("&amp; after");
	});

	it("Should escape HTML-significant characters in the hidden text", () => {
		// Arrange

		const pages = [
			{ before: "Before ", hidden: `"quoted"`, after: " after" },
		];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>Before {{&quot;quoted&quot;}} after</p>");
	});

	it("Should hide the selected occurrence rather than the first when the selected text repeats on the page", () => {
		// Arrange

		const pages = [
			{
				before: "Selected first, ",
				hidden: "Selected",
				after: " second",
			},
		];

		// Act

		const html = clozeTextToHtml(pages);

		// Assert

		expect(html).toBe("<p>Selected first, {{Selected}} second</p>");
	});
});

describe("buildExtractDto", () => {
	it("Should return null when every page's selected text is blank", () => {
		// Arrange

		const pages = ["", "   "];

		// Act

		const dto = buildExtractDto(pages, PARENT);

		// Assert

		expect(dto).toBeNull();
	});

	it("Should build an extract dto naming, parenting and containing the selected text", () => {
		// Arrange

		const pages = ["Selected phrase"];

		// Act

		const dto = buildExtractDto(pages, PARENT);

		// Assert

		expect(dto).not.toBeNull();
		expect(dto!.meta).toEqual({
			name: null,
			parent: PARENT,
			origin: { type: "inherited" },
		});
		expect(collectText(parseRoot(dto!.content))).toBe("Selected phrase");
	});
});

describe("buildClozeCardDto", () => {
	it("Should return null when the selected text is blank", () => {
		// Arrange

		const pages = [
			{ before: "Some full ", hidden: "", after: "page text" },
		];

		// Act

		const dto = buildClozeCardDto(pages, META);

		// Assert

		expect(dto).toBeNull();
	});

	it("Should build a cloze of the page text hiding the selection", () => {
		// Arrange

		const pages = [
			{ before: "Before ", hidden: "Selected", after: " After" },
		];

		// Act

		const dto = buildClozeCardDto(pages, META);

		// Assert

		expect(dto).not.toBeNull();
		expect(dto!.meta).toEqual({
			name: null,
			parent: PARENT,
			origin: { type: "inherited" },
		});

		const textRoot = clozeTextOf(dto!);
		expect(collectText(textRoot)).toBe("Before {{Selected}} After");
	});

	it("Should keep the hidden text intact when the selection contains a double quote", () => {
		// Arrange

		const pages = [
			{ before: "Before ", hidden: `"quoted phrase"`, after: " after" },
		];

		// Act

		const dto = buildClozeCardDto(pages, META);

		// Assert

		expect(collectText(clozeTextOf(dto!))).toBe(
			`Before {{"quoted phrase"}} after`,
		);
	});
});
