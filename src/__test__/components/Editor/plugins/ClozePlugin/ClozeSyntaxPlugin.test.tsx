import { act, fireEvent, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { EditorRefPlugin } from "@lexical/react/LexicalEditorRefPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import {
	$createListItemNode,
	$createListNode,
	ListItemNode,
	ListNode,
} from "@lexical/list";
import { CodeHighlightNode, CodeNode } from "@lexical/code-core";
import { $createLinkNode, $isLinkNode, LinkNode } from "@lexical/link";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	$getSelection,
	$isRangeSelection,
	DELETE_CHARACTER_COMMAND,
	HISTORY_PUSH_TAG,
	LexicalEditor,
	TextNode,
	UNDO_COMMAND,
} from "lexical";
import {
	lexicalJsonToText,
	serializedNodesToLexicalJson,
	type SerializedLexicalNodeTree,
} from "../../../../../components/Editor/lexicalJsonConversion";
import { $dfs } from "@lexical/utils";
import {
	$isClozePartNode,
	ClozePartNode,
	toPlainSyntax,
} from "../../../../../components/Editor/plugins/ClozePlugin/ClozePartNode";
import {
	ANSWER_HIDDEN_ATTRIBUTE,
	CLOZE_TOKEN_ATTRIBUTE,
	ClozeTokenNode,
} from "../../../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import { ClozeSyntaxPlugin } from "../../../../../components/Editor/plugins/ClozePlugin/ClozeSyntaxPlugin";
import {
	$createHighlightNode,
	$isHighlightNode,
	HighlightNode,
} from "../../../../../components/Editor/plugins/HighlightPlugin/HighlightNode";

function renderEditor(answerHidden = false): LexicalEditor {
	return renderToggleable(answerHidden).editor;
}

/** Renders the editor, giving a way to show or hide its answers after. */
function renderToggleable(answerHidden: boolean) {
	const ref: { current: LexicalEditor | null } = { current: null };
	const tree = (hidden: boolean) => (
		<div {...{ [ANSWER_HIDDEN_ATTRIBUTE]: hidden || undefined }}>
			<LexicalComposer
				initialConfig={{
					namespace: "cloze-test",
					nodes: [
						ClozePartNode,
						ClozeTokenNode,
						CodeHighlightNode,
						CodeNode,
					],
					onError: error => {
						throw error;
					},
				}}>
				<RichTextPlugin
					contentEditable={<ContentEditable />}
					ErrorBoundary={LexicalErrorBoundary}
				/>
				<HistoryPlugin delay={0} />
				<EditorRefPlugin editorRef={ref} />
				<ClozeSyntaxPlugin answerHidden={hidden} />
			</LexicalComposer>
		</div>
	);
	const { rerender } = render(tree(answerHidden), {
		wrapper: MantineProvider,
	});
	return {
		editor: ref.current!,
		setHidden: (hidden: boolean) => rerender(tree(hidden)),
	};
}

/** Renders an asked or shown editor that also takes lists, links and highlights. */
function renderListEditor(answerHidden: boolean): LexicalEditor {
	const ref: { current: LexicalEditor | null } = { current: null };
	render(
		<div {...{ [ANSWER_HIDDEN_ATTRIBUTE]: answerHidden || undefined }}>
			<LexicalComposer
				initialConfig={{
					namespace: "cloze-test",
					nodes: [
						ClozePartNode,
						ClozeTokenNode,
						CodeHighlightNode,
						CodeNode,
						ListNode,
						ListItemNode,
						HighlightNode,
						LinkNode,
					],
					onError: error => {
						throw error;
					},
				}}>
				<RichTextPlugin
					contentEditable={<ContentEditable />}
					ErrorBoundary={LexicalErrorBoundary}
				/>
				<HistoryPlugin delay={0} />
				<EditorRefPlugin editorRef={ref} />
				<ClozeSyntaxPlugin answerHidden={answerHidden} />
			</LexicalComposer>
		</div>,
		{ wrapper: MantineProvider },
	);
	return ref.current!;
}

/** Writes one paragraph of `text`, then runs `$select` on its text, as typing it leaves it. */
function write(
	editor: LexicalEditor,
	text: string,
	$select: (node: TextNode) => void = node => node.selectEnd(),
) {
	act(() =>
		editor.update(
			() => {
				const node = $createTextNode(text);
				$getRoot().clear().append($createParagraphNode().append(node));
				$select(node);
			},
			{ discrete: true },
		),
	);
}

const readParts = (editor: LexicalEditor) =>
	editor.getEditorState().read(() =>
		$getRoot()
			.getAllTextNodes()
			.map(node => [
				node.getTextContent(),
				$isClozePartNode(node) ? node.getPart() : null,
			]),
	);

const readText = (editor: LexicalEditor) =>
	editor.getEditorState().read(() => $getRoot().getTextContent());

const hintFields = () =>
	screen.getAllByRole("textbox", { name: "Hint of a hidden answer" });

/** The text as the reader sees it, with the brackets and dots the CSS draws. */
const shownText = (editor: LexicalEditor) => {
	const root = editor.getRootElement()!.cloneNode(true) as HTMLElement;
	for (const token of root.querySelectorAll(`[${CLOZE_TOKEN_ATTRIBUTE}]`))
		token.replaceWith(`[${token.textContent || "..."}]`);
	return root.textContent;
};

/** Edits a hint as the browser does, changing its element and saying so. */
const typeHint = (field: HTMLElement, hint: string) =>
	act(async () => {
		field.textContent = hint;
		field.dispatchEvent(new InputEvent("input", { bubbles: true }));
	});

const savedText = (editor: LexicalEditor) => {
	const json = toPlainSyntax(JSON.stringify(editor.getEditorState()));
	expect(json).not.toContain(ClozeTokenNode.getType());
	return editor
		.parseEditorState(json)
		.read(() => $getRoot().getTextContent());
};

/** Makes an edit of its own in the undo history. */
const edit = (editor: LexicalEditor, $change: () => void) =>
	act(async () => editor.update($change, { tag: HISTORY_PUSH_TAG }));

describe("ClozeSyntaxPlugin", () => {
	it("Should mark each part of the syntax when {{Paris::city}} is written", () => {
		// Arrange

		const editor = renderEditor();

		// Act

		write(editor, "In {{Paris::city}} now");

		// Assert

		expect(readParts(editor)).toEqual([
			["In ", null],
			["{{", "open"],
			["Paris", "answer"],
			["::", "separator"],
			["city", "hint"],
			["}}", "close"],
			[" now", null],
		]);
	});

	it("Should read the marks back as plain text when saved", () => {
		// Arrange

		const editor = renderEditor();

		// Act

		write(editor, "In {{Paris}} now");

		// Assert

		const json = toPlainSyntax(
			JSON.stringify(editor.getEditorState().toJSON()),
		);
		expect(json).not.toContain("cloze-part");
		const reread = editor.parseEditorState(
			JSON.stringify(editor.getEditorState().toJSON()),
		);
		expect(
			reread.read(() =>
				$getRoot().getAllTextNodes().some($isClozePartNode),
			),
		).toBe(false);
	});

	it("Should fold a shown cloze to its answer unless the caret is in it", async () => {
		// Arrange

		const editor = renderEditor();
		write(editor, "In {{Paris::city}} now");
		const isFolded = (text: string) =>
			editor.getEditorState().read(() => {
				const node = $getRoot()
					.getAllTextNodes()
					.find(node => node.getTextContent() === text)!;
				return editor
					.getElementByKey(node.getKey())!
					.hasAttribute("data-cloze-folded");
			});
		const foldedAway = isFolded("::");

		// Act

		editor.getRootElement()!.focus();
		await act(async () =>
			editor.update(() =>
				$getRoot()
					.getAllTextNodes()
					.find(node => node.getTextContent() === "Paris")!
					.select(2, 2),
			),
		);

		// Assert

		expect(foldedAway).toBe(true);
		expect(isFolded("::")).toBe(false);
		expect(isFolded("Paris")).toBe(false);
	});

	it("Should fold an escape away from the caret but show it when the caret is beside it", async () => {
		// Arrange

		const editor = renderEditor();
		write(editor, String.raw`Use \{\{name\}\} and {{\{Vec\}}}`);
		const escapesFolded = () =>
			editor.getEditorState().read(() =>
				$getRoot()
					.getAllTextNodes()
					.filter(
						node =>
							$isClozePartNode(node) &&
							node.getPart() === "escape",
					)
					.map(node =>
						editor
							.getElementByKey(node.getKey())!
							.hasAttribute("data-cloze-folded"),
					),
			);
		const foldedAway = escapesFolded();

		// Act

		editor.getRootElement()!.focus();
		await act(async () =>
			editor.update(() => $getRoot().getAllTextNodes()[0].selectEnd()),
		);

		// Assert

		expect(foldedAway).toEqual(Array(6).fill(true));
		expect(escapesFolded()).toEqual([false, true, true, true, true, true]);
	});

	it("Should tag inline code inside a cloze but not outside it when it's marked", () => {
		// Arrange

		const editor = renderEditor();

		// Act

		act(() =>
			editor.update(
				() => {
					$getRoot()
						.clear()
						.append(
							$createParagraphNode().append(
								$createTextNode("{{"),
								$createTextNode("x").toggleFormat("code"),
								$createTextNode("}} and "),
								$createTextNode("y").toggleFormat("code"),
							),
						);
				},
				{ discrete: true },
			),
		);

		// Assert

		const tagged = editor.getEditorState().read(() =>
			$getRoot()
				.getAllTextNodes()
				.filter(node => node.hasFormat("code"))
				.map(node =>
					editor
						.getElementByKey(node.getKey())!
						.hasAttribute("data-in-cloze"),
				),
		);
		expect(tagged).toEqual([true, false]);
	});

	it("Should leave a cloze without a hint as written when it isn't asked", () => {
		// Arrange

		const editor = renderEditor();

		// Act

		write(editor, "In {{Paris}} now");

		// Assert

		expect(readText(editor)).toBe("In {{Paris}} now");
	});

	it("Should leave the text unmarked when its braces aren't closed", () => {
		// Arrange

		const editor = renderEditor();

		// Act

		write(editor, "In {{Paris now");

		// Assert

		expect(readParts(editor)).toEqual([["In {{Paris now", null]]);
	});

	it.each([
		{ text: "In {{Paris::city}} now", shown: "In [city] now" },
		{ text: "In {{Paris}} now", shown: "In [...] now" },
		{ text: "In {{c1::Paris::city}} now", shown: "In [city] now" },
		{ text: "{{Paris::a}}{{Rome::b}}", shown: "[a][b]" },
		{
			text: String.raw`Use {{std\:\:vector::a\:\:b}}`,
			shown: "Use [a::b]",
		},
	])(
		"Should show only the hint but save the text as written when $text is asked",
		({ text, shown }) => {
			// Arrange

			const editor = renderEditor(true);

			// Act

			write(editor, text);

			// Assert

			expect(shownText(editor)).toBe(shown);
			expect(savedText(editor)).toBe(text);
		},
	);

	it("Should put the text back as written when the answer is shown", async () => {
		// Arrange

		const { editor, setHidden } = renderToggleable(true);
		write(editor, "In {{Paris::city}} and {{Rome}}");

		// Act

		await act(async () => setHidden(false));

		// Assert

		expect(readParts(editor)).toEqual([
			["In ", null],
			["{{", "open"],
			["Paris", "answer"],
			["::", "separator"],
			["city", "hint"],
			["}}", "close"],
			[" and ", null],
			["{{", "open"],
			["Rome", "answer"],
			["}}", "close"],
		]);
	});

	it("Should keep an answer's formatting when it's asked and shown again", async () => {
		// Arrange

		const { editor, setHidden } = renderToggleable(true);
		act(() =>
			editor.update(
				() => {
					$getRoot()
						.clear()
						.append(
							$createParagraphNode().append(
								$createTextNode("{{New "),
								$createTextNode("York").toggleFormat("italic"),
								$createTextNode("::city}}"),
							),
						);
				},
				{ discrete: true },
			),
		);

		// Act

		await act(async () => setHidden(false));

		// Assert

		const italic = editor.getEditorState().read(() =>
			$getRoot()
				.getAllTextNodes()
				.filter(node => node.hasFormat("italic"))
				.map(node => node.getTextContent()),
		);
		expect(italic).toEqual(["York"]);
		expect(readText(editor)).toBe("{{New York::city}}");
	});

	it("Should delete a cloze whole and bring it back on undo when Backspace is pressed after it", async () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now", node => node.selectEnd());
		await edit(editor, () => {
			$getRoot().getAllTextNodes()[1].select(0, 0);
		});

		// Act

		await edit(editor, () => {
			editor.dispatchCommand(DELETE_CHARACTER_COMMAND, true);
		});
		const deleted = readText(editor);
		await act(async () => {
			editor.dispatchCommand(UNDO_COMMAND, undefined);
		});

		// Assert

		expect(deleted).toBe("In  now");
		expect(shownText(editor)).toBe("In [city] now");
	});

	it("Should show a cloze deleted while asked as text when that's undone after showing the answer", async () => {
		// Arrange

		const { editor, setHidden } = renderToggleable(true);
		write(editor, "In {{Paris::city}} now");
		await edit(editor, () => {
			$getRoot().clear().append($createParagraphNode());
		});
		await act(async () => setHidden(false));

		// Act

		await act(async () => {
			editor.dispatchCommand(UNDO_COMMAND, undefined);
		});

		// Assert

		expect(readParts(editor)).toContainEqual(["Paris", "answer"]);
	});

	it("Should hide an answer again when undoing past where the card was asked", async () => {
		// Arrange

		const { editor, setHidden } = renderToggleable(false);
		write(editor, "In {{Paris::city}} now");
		await edit(editor, () => {
			$getRoot().clear().append($createParagraphNode());
		});
		await act(async () => setHidden(true));

		// Act

		await act(async () => {
			editor.dispatchCommand(UNDO_COMMAND, undefined);
		});

		// Assert

		expect(shownText(editor)).toBe("In [city] now");
	});

	it.each([
		{ hint: "a::b", saved: String.raw`{{Paris::a\:\:b}}` },
		{ hint: ":a", saved: String.raw`{{Paris::\:a}}` },
		{ hint: "a}}", saved: String.raw`{{Paris::a\}\}}}` },
		{ hint: "a\\", saved: String.raw`{{Paris::a\\}}` },
		{ hint: ".", saved: "{{Paris::.}}" },
		{ hint: "", saved: "{{Paris}}" },
	])(
		"Should save $saved and keep the answer when '$hint' is typed as the hint",
		async ({ hint, saved }) => {
			// Arrange

			const { editor, setHidden } = renderToggleable(true);
			write(editor, "{{Paris::city}}");

			// Act

			await typeHint(hintFields()[0], hint);
			const field = hintFields()[0];
			const text = savedText(editor);
			await act(async () => setHidden(false));

			// Assert

			expect(field).toHaveTextContent(hint);
			expect(text).toBe(saved);
			expect(readParts(editor)).toContainEqual(["Paris", "answer"]);
		},
	);

	it.each([
		{ typed: null, shown: "", saved: "{{Paris}}" },
		{ typed: "city...", shown: "city...", saved: "{{Paris::city...}}" },
		{ typed: "", shown: "", saved: "{{Paris}}" },
	])(
		"Should give an empty hint dots to edit and save $saved when left with '$typed'",
		async ({ typed, shown, saved }) => {
			// Arrange

			const editor = renderEditor(true);
			write(editor, "{{Paris}}");
			const [field] = hintFields();

			// Act

			// jsdom focuses no editable span.
			act(() => void fireEvent.focusIn(field));
			const given = field.textContent;
			if (typed !== null) await typeHint(field, typed);
			act(() => void fireEvent.focusOut(field));

			// Assert

			expect(given).toBe("...");
			expect(hintFields()[0].textContent).toBe(shown);
			expect(savedText(editor)).toBe(saved);
		},
	);

	it("Should change only the edited hint when the text has several clozes", async () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "{{Paris::city}} in {{France}}");

		// Act

		await typeHint(hintFields()[1], "country");

		// Assert

		expect(savedText(editor)).toBe(
			"{{Paris::city}} in {{France::country}}",
		);
	});

	it("Should move the caret to the text after the cloze when ArrowRight is pressed at the hint's end", async () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now", node => node.select(3, 3));
		const [field] = hintFields();
		getSelection()!.selectAllChildren(field);
		getSelection()!.collapseToEnd();

		// Act

		await act(async () => {
			field.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "ArrowRight",
					bubbles: true,
					cancelable: true,
				}),
			);
		});

		// Assert

		const caret = editor.getEditorState().read(() => {
			const selection = $getSelection();
			return $isRangeSelection(selection)
				? [
						selection.anchor.getNode().getTextContent(),
						selection.anchor.offset,
					]
				: null;
		});
		expect(caret).toEqual([" now", 0]);
	});

	it("Should turn a cloze copied while asked back into its text when it's put in other content", () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now");
		const { children } = editor.getEditorState().toJSON()
			.root as unknown as SerializedLexicalNodeTree;

		// Act

		const json = serializedNodesToLexicalJson(children!);

		// Assert

		expect(json).not.toContain(ClozeTokenNode.getType());
		expect(lexicalJsonToText(json)).toBe("In {{Paris::city}} now");
	});

	it.each([
		["all of the link", "", "{{Paris}}", ""],
		["part of the link", "", "the city {{Paris}} here", ""],
		["the link and its braces around it", "{{", "Paris", "}}"],
		["text running out of the link", "", "the {{Par", "is}}"],
	])(
		"Should hide a cloze and keep its link when it's %s",
		async (_, before, linked, after) => {
			// Arrange

			const editor = renderListEditor(true);

			// Act

			await act(async () =>
				editor.update(() => {
					$getRoot()
						.clear()
						.append(
							$createParagraphNode().append(
								$createTextNode(`In ${before}`),
								$createLinkNode("https://a.b").append(
									$createTextNode(linked),
								),
								$createTextNode(`${after}.`),
							),
						);
				}),
			);

			// Assert

			const written = `In ${before}${linked}${after}.`;
			expect(shownText(editor)).toBe(
				written.replace("{{Paris}}", "[...]"),
			);
			expect(savedText(editor)).toBe(written);
			const saved = editor.parseEditorState(
				toPlainSyntax(JSON.stringify(editor.getEditorState())),
			);
			expect(
				saved.read(() =>
					$dfs()
						.filter(({ node }) => $isLinkNode(node))
						.map(({ node }) => node.getTextContent())
						.join(""),
				),
			).toBe(linked);
		},
	);

	it("Should hide a cloze in a list item when the answer is hidden", () => {
		// Arrange

		const editor = renderListEditor(true);

		// Act

		act(() =>
			editor.update(
				() => {
					const item = $createListItemNode().append(
						$createTextNode("Capital: {{Paris}}"),
					);
					$getRoot()
						.clear()
						.append($createListNode("bullet").append(item));
				},
				{ discrete: true },
			),
		);

		// Assert

		expect(shownText(editor)).toBe("Capital: [...]");
	});

	it.each([
		{ where: "over the whole cloze", parts: ["", "in {{Paris}}", ""] },
		{ where: "in the answer", parts: ["in {{Pa", "ri", "s}} now"] },
		{ where: "ending in the answer", parts: ["", "in {{Pa", "ris}} now"] },
		{
			where: "starting in the answer",
			parts: ["in {{Pa", "ris}} now", ""],
		},
	])(
		"Should hide a cloze and keep the highlight when it has one $where",
		async ({ parts: [before, marked, after] }) => {
			// Arrange

			const editor = renderListEditor(true);

			// Act

			await act(async () =>
				editor.update(() => {
					const highlight = $createHighlightNode(
						["extract-1"],
						"yellow",
					);
					highlight.append($createTextNode(marked));
					const paragraph = $createParagraphNode();
					if (before) paragraph.append($createTextNode(before));
					paragraph.append(highlight);
					if (after) paragraph.append($createTextNode(after));
					$getRoot().clear().append(paragraph);
				}),
			);

			// Assert

			const text = before + marked + after;
			expect(shownText(editor)).toBe(text.replace("{{Paris}}", "[...]"));
			const restored = editor.parseEditorState(
				toPlainSyntax(JSON.stringify(editor.getEditorState())),
			);
			const highlighted = restored.read(() =>
				$dfs()
					.filter(({ node }) => $isHighlightNode(node))
					.map(({ node }) => node.getTextContent())
					.join(""),
			);
			expect(savedText(editor)).toBe(text);
			expect(highlighted).toBe(marked);
		},
	);
});
