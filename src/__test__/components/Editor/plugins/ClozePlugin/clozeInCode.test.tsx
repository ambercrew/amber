import { act, fireEvent, screen } from "@testing-library/react";
import { $isCodeHighlightNode } from "@lexical/code-core";
import { $getRoot, getNearestEditorFromDOMNode } from "lexical";
import { markdownToLexicalJson } from "../../../../../components/Editor/lexicalJsonConversion";
import { ANSWER_HIDDEN_ATTRIBUTE } from "../../../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import { toPlainSyntax } from "../../../../../components/Editor/plugins/ClozePlugin/ClozePartNode";
import { ClozeSyntaxPlugin } from "../../../../../components/Editor/plugins/ClozePlugin/ClozeSyntaxPlugin";
import ElementEditor from "../../../../../features/ElementViewer/components/ElementEditor";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

vi.mock("../../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

// jsdom lays nothing out and has no `Range.getClientRects`, so the selection's menu anchors to an empty rect.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

/** Renders a card's text holding `code` in a code block, once it's highlighted. */
async function renderCode(code: string, asked: boolean) {
	const content = markdownToLexicalJson(`\`\`\`javascript\n${code}\n\`\`\``);
	const tree = (hidden: boolean) => (
		<div {...{ [ANSWER_HIDDEN_ATTRIBUTE]: hidden || undefined }}>
			<ElementEditor
				initialContent={content}
				buttons={[]}
				onChange={() => Promise.resolve()}>
				<ClozeSyntaxPlugin answerHidden={hidden} />
			</ElementEditor>
		</div>
	);
	const { rerender } = renderWithProviders(tree(asked));
	const root = screen.getByLabelText("Rich text editor");
	const editor = getNearestEditorFromDOMNode(root)!;
	const isHighlighted = () =>
		editor.read(() =>
			$getRoot()
				.getAllTextNodes()
				.some(node => $isCodeHighlightNode(node) && node.getStyle()),
		);
	await act(() => vi.waitFor(() => expect(isHighlighted()).toBe(true)));
	return {
		root,
		editor,
		setAsked: async (hidden: boolean) => {
			rerender(tree(hidden));
			await act(async () => {});
		},
		saved: () =>
			editor
				.parseEditorState(
					toPlainSyntax(JSON.stringify(editor.getEditorState())),
				)
				.read(() => $getRoot().getTextContent()),
		foldedEscapes: () =>
			[...root.querySelectorAll("[data-cloze-folded]")].filter(
				element => element.textContent === "\\",
			).length,
	};
}

describe("Clozes in a code block", () => {
	it.each([
		["on one line", "const a = {{secret}};"],
		["over several lines", "const a = {{secret(\n  1,\n)::call}};\na();"],
	])(
		"Should hide the answer each time it's asked when the cloze is %s",
		async (_, code) => {
			// Arrange

			const { root, setAsked, saved } = await renderCode(code, true);
			const hiddenFirst = !root.textContent.includes("secret");

			// Act

			await setAsked(false);
			const shown = root.textContent.includes("secret");
			await setAsked(true);

			// Assert

			expect(hiddenFirst).toBe(true);
			expect(shown).toBe(true);
			expect(root.textContent).not.toContain("secret");
			expect(saved()).toBe(code);
		},
	);

	it.each([true, false])(
		"Should indent the selected lines and keep their clozes when Tab is pressed and asked is %s",
		async asked => {
			// Arrange

			const { editor, root, saved } = await renderCode(
				"const a = {{secret}};\nb();",
				asked,
			);
			await act(async () =>
				editor.update(() => {
					const texts = $getRoot().getAllTextNodes();
					const selection = texts[0].select(0, 0);
					const last = texts[texts.length - 1];
					selection.focus.set(
						last.getKey(),
						last.getTextContentSize(),
						"text",
					);
				}),
			);

			// Act

			await act(async () => void fireEvent.keyDown(root, { key: "Tab" }));

			// Assert

			expect(saved()).toBe("\tconst a = {{secret}};\n\tb();");
			expect(root.textContent.includes("secret")).toBe(!asked);
		},
	);

	it("Should leave backslashes alone when the code holds no cloze", async () => {
		// Arrange & Act

		const code = String.raw`const a = "\\d\{";`;
		const { root, foldedEscapes } = await renderCode(code, false);

		// Assert

		expect(root.textContent).toContain(code);
		expect(foldedEscapes()).toBe(0);
	});

	it.each([true, false])(
		"Should fold what escapes the code's own braces when asked is %s",
		async asked => {
			// Arrange & Act

			const { foldedEscapes } = await renderCode(
				String.raw`const a = \{\{ b: {{1}} \}\};`,
				asked,
			);

			// Assert

			expect(foldedEscapes()).toBe(4);
		},
	);
});
