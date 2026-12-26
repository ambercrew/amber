import { renderMarkdown } from "../../../../features/Ai/utils/renderMarkdown";

const REMOTE = "https://evil.example/?q=secret";

function render(markdown: string) {
	const container = document.createElement("div");
	container.innerHTML = renderMarkdown(markdown);
	return container;
}

describe("renderMarkdown", () => {
	it.each([
		`![Chart](${REMOTE})`,
		`<img src="${REMOTE}" alt="Chart">`,
		`<img src="//evil.example/?q=secret" alt="Chart">`,
	])("Should show a link when given the remote image %s", markdown => {
		// Arrange & Act

		const actual = render(markdown);

		// Assert

		expect(actual.querySelector("img")).toBeNull();
		expect(actual.querySelector("a")).toHaveTextContent("Chart");
		expect(actual.querySelector("a")?.getAttribute("href")).toContain(
			"evil.example",
		);
	});

	it("Should keep only the image's text when its source is relative", () => {
		// Arrange & Act

		const actual = render("![Chart](chart.png)");

		// Assert

		expect(actual.querySelector("img, a")).toBeNull();
		expect(actual).toHaveTextContent("Chart");
	});

	it("Should keep only the image's text when it's in a link", () => {
		// Arrange & Act

		const actual = render(`[![Chart](${REMOTE})](https://example.com)`);

		// Assert

		expect(actual.querySelector("img")).toBeNull();
		expect(actual.querySelectorAll("a")).toHaveLength(1);
		expect(actual.querySelector("a")).toHaveTextContent("Chart");
	});

	it.each([
		`amber-asset:${"a".repeat(64)}`,
		"data:image/png;base64,iVBORw0KGgo=",
	])("Should keep the image when its source is local: %s", src => {
		// Arrange & Act

		const actual = render(`![Chart](${src})`);

		// Assert

		expect(actual.querySelector("img")).toHaveAttribute("src", src);
	});

	it.each([
		`background:url(${REMOTE})`,
		`background:u\\72l(${REMOTE})`,
		`background:image-set('${REMOTE}' 1x)`,
	])("Should drop the style when it could load something: %s", style => {
		// Arrange & Act

		const actual = render(`<span style="${style}">Text</span>`);

		// Assert

		expect(actual.querySelector("span")).not.toHaveAttribute("style");
		expect(actual).toHaveTextContent("Text");
	});

	it("Should keep the layout styles when given math", () => {
		// Arrange & Act

		const actual = render("$\\hat{f} + \\sqrt{x}$");

		// Assert

		expect(actual.querySelector(".katex [style*='height']")).toBeTruthy();
		expect(actual.querySelector("svg path")).toBeTruthy();
	});
});
