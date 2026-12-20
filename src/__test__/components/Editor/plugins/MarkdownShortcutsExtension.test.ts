import { buildEditorFromExtensions } from "@lexical/extension";
import { $isCodeNode } from "@lexical/code-core";
import { $isLinkNode, LinkExtension } from "@lexical/link";
import { ListExtension } from "@lexical/list";
import { RichTextExtension } from "@lexical/rich-text";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	$getSelection,
	$isRangeSelection,
	$isTextNode,
	defineExtension,
	KEY_ENTER_COMMAND,
	type LexicalEditor,
} from "lexical";
import { MarkdownShortcutsExtension } from "../../../../components/Editor/plugins/MarkdownShortcutsExtension";

function buildEditor(): LexicalEditor {
	const editor = buildEditorFromExtensions(
		defineExtension({
			name: "test",
			dependencies: [
				RichTextExtension,
				LinkExtension,
				ListExtension,
				MarkdownShortcutsExtension,
			],
			onError: error => {
				throw error;
			},
		}),
	);
	editor.update(
		() => {
			const paragraph = $createParagraphNode();
			$getRoot().clear().append(paragraph);
			paragraph.select();
		},
		{ discrete: true },
	);
	return editor;
}

// Each character is its own update, as typing is; the shortcuts then convert in a later update.
async function type(editor: LexicalEditor, text: string) {
	for (const character of text) {
		editor.update(
			() => {
				const selection = $getSelection();
				if ($isRangeSelection(selection))
					selection.insertText(character);
			},
			{ discrete: true },
		);
	}
	await Promise.resolve();
}

describe("MarkdownShortcutsExtension", () => {
	it.each(["---", "***", "___"])(
		"Should turn the line into a horizontal rule when Enter follows %s",
		async markdown => {
			// Arrange

			const editor = buildEditor();
			editor.setRootElement(document.createElement("div"));
			await type(editor, markdown);

			// Act

			editor.dispatchCommand(
				KEY_ENTER_COMMAND,
				new KeyboardEvent("keydown", { key: "Enter" }),
			);
			await Promise.resolve();

			// Assert

			const blocks = editor.getEditorState().read(() =>
				$getRoot()
					.getChildren()
					.map(node => node.getType()),
			);
			expect(blocks).toEqual(["horizontalrule", "paragraph"]);
		},
	);

	it("Should keep the rest of the line when three dashes are typed before bold text", async () => {
		// Arrange

		const editor = buildEditor();
		editor.update(
			() => {
				const start = $createTextNode("x");
				const paragraph = $createParagraphNode().append(
					start,
					$createTextNode("kept").toggleFormat("bold"),
				);
				$getRoot().clear().append(paragraph);
				start.select(0, 1);
			},
			{ discrete: true },
		);

		// Act

		await type(editor, "--- new ");

		// Assert

		const blocks = editor.getEditorState().read(() =>
			$getRoot()
				.getChildren()
				.map(node => [node.getType(), node.getTextContent().trim()]),
		);
		expect(blocks).toEqual([
			["horizontalrule", ""],
			["paragraph", "new kept"],
		]);
	});

	it("Should put a horizontal rule above the caret's line when given three dashes and a space", async () => {
		// Arrange

		const editor = buildEditor();

		// Act

		await type(editor, "--- after");

		// Assert

		const blocks = editor.getEditorState().read(() =>
			$getRoot()
				.getChildren()
				.map(node => [node.getType(), node.getTextContent().trim()]),
		);
		expect(blocks).toEqual([
			["horizontalrule", ""],
			["paragraph", "after"],
		]);
	});

	it("Should format text as inline code when it is wrapped in backticks", async () => {
		// Arrange

		const editor = buildEditor();

		// Act

		await type(editor, "run `npm test`");

		// Assert

		const codeTexts = editor.getEditorState().read(() =>
			$getRoot()
				.getAllTextNodes()
				.filter(node => $isTextNode(node) && node.hasFormat("code"))
				.map(node => node.getTextContent()),
		);
		expect(codeTexts).toEqual(["npm test"]);
	});

	it("Should create a code block in the language when a fence with a language is typed", async () => {
		// Arrange

		const editor = buildEditor();

		// Act

		await type(editor, "```python ");

		// Assert

		const language = editor.getEditorState().read(() => {
			const code = $getRoot().getFirstChild();
			return $isCodeNode(code) ? code.getLanguage() : null;
		});
		expect(language).toBe("python");
	});

	it.each([
		["# ", "heading"],
		["> ", "quote"],
		["- ", "list"],
		["1. ", "list"],
	])("Should convert the block when %j is typed", async (text, expected) => {
		// Arrange

		const editor = buildEditor();

		// Act

		await type(editor, text);

		// Assert

		const blockType = editor
			.getEditorState()
			.read(() => $getRoot().getFirstChildOrThrow().getType());
		expect(blockType).toBe(expected);
	});

	it.each([
		["**word**", "bold"],
		["~~word~~", "strikethrough"],
	] as const)(
		"Should format the text when %j is typed",
		async (text, format) => {
			// Arrange

			const editor = buildEditor();

			// Act

			await type(editor, text);

			// Assert

			const [content, formatted] = editor.getEditorState().read(() => {
				const [node] = $getRoot().getAllTextNodes();
				return [node.getTextContent(), node.hasFormat(format)];
			});
			expect(content).toBe("word");
			expect(formatted).toBe(true);
		},
	);

	it("Should create a link when a Markdown link is typed", async () => {
		// Arrange

		const editor = buildEditor();

		// Act

		await type(editor, "see [docs](https://example.com/a)");

		// Assert

		const link = editor.getEditorState().read(() => {
			const node = $getRoot().getLastDescendant()?.getParent();
			return $isLinkNode(node)
				? [node.getTextContent(), node.getURL()]
				: null;
		});
		expect(link).toEqual(["docs", "https://example.com/a"]);
	});

	it("Should leave single asterisks and underscores when an equation is typed", async () => {
		// Arrange

		const editor = buildEditor();

		// Act

		await type(editor, "$a*b*c + _d_$");

		// Assert

		const content = editor
			.getEditorState()
			.read(() => $getRoot().getTextContent());
		expect(content).toBe("$a*b*c + _d_$");
	});
});
