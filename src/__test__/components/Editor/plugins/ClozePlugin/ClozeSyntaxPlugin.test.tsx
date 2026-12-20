import { act, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { EditorRefPlugin } from "@lexical/react/LexicalEditorRefPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import {
	$createListItemNode,
	$createListNode,
	ListItemNode,
	ListNode,
} from "@lexical/list";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	$getSelection,
	$isRangeSelection,
	COMMAND_PRIORITY_HIGH,
	CONTROLLED_TEXT_INSERTION_COMMAND,
	LexicalEditor,
	TextNode,
} from "lexical";
import {
	$isClozePartNode,
	ClozePartNode,
	toPlainSyntax,
} from "../../../../../components/Editor/plugins/ClozePlugin/ClozePartNode";
import { ClozeSyntaxPlugin } from "../../../../../components/Editor/plugins/ClozePlugin/ClozeSyntaxPlugin";
import {
	$createHighlightNode,
	HighlightNode,
} from "../../../../../components/Editor/plugins/HighlightPlugin/HighlightNode";

function renderEditor(answerHidden = false): LexicalEditor {
	return renderToggleable(answerHidden).editor;
}

/** Renders the editor, giving a way to show or hide its answers after. */
function renderToggleable(answerHidden: boolean) {
	const ref: { current: LexicalEditor | null } = { current: null };
	const tree = (hidden: boolean) => (
		<LexicalComposer
			initialConfig={{
				namespace: "cloze-test",
				nodes: [ClozePartNode],
				onError: error => {
					throw error;
				},
			}}>
			<RichTextPlugin
				contentEditable={<ContentEditable />}
				ErrorBoundary={LexicalErrorBoundary}
			/>
			<EditorRefPlugin editorRef={ref} />
			<ClozeSyntaxPlugin answerHidden={hidden} />
		</LexicalComposer>
	);
	const { rerender } = render(tree(answerHidden), {
		wrapper: MantineProvider,
	});
	return {
		editor: ref.current!,
		setHidden: (hidden: boolean) => rerender(tree(hidden)),
	};
}

/** Renders an asked or shown editor that also takes lists and highlights. */
function renderListEditor(answerHidden: boolean): LexicalEditor {
	const ref: { current: LexicalEditor | null } = { current: null };
	render(
		<LexicalComposer
			initialConfig={{
				namespace: "cloze-test",
				nodes: [ClozePartNode, ListNode, ListItemNode, HighlightNode],
				onError: error => {
					throw error;
				},
			}}>
			<RichTextPlugin
				contentEditable={<ContentEditable />}
				ErrorBoundary={LexicalErrorBoundary}
			/>
			<EditorRefPlugin editorRef={ref} />
			<ClozeSyntaxPlugin answerHidden={answerHidden} />
		</LexicalComposer>,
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

	it("Should give a cloze written without a hint a ... to type over when it's asked", () => {
		// Arrange

		const editor = renderEditor(true);

		// Act

		write(editor, "In {{Paris}} now");

		// Assert

		expect(readParts(editor)).toEqual([
			["In ", null],
			["{{", "open"],
			["Paris", "answer"],
			["::", "separator"],
			["...", "hint"],
			["}}", "close"],
			[" now", null],
		]);
	});

	it("Should take out the ... it gave but keep a typed hint when the answer is shown again", async () => {
		// Arrange

		const { editor, setHidden } = renderToggleable(true);
		write(editor, "In {{Paris}} and {{Rome::city}} now");

		// Act

		await act(async () => setHidden(false));

		// Assert

		expect(readText(editor)).toBe("In {{Paris}} and {{Rome::city}} now");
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

	it("Should leave out a ... hint but keep an answer's escaped braces and colons when saved", () => {
		// Arrange

		const editor = renderEditor();
		write(editor, String.raw`Use {{\{\{Vec\:\:std\}\}::...}}`);

		// Act

		const json = toPlainSyntax(
			JSON.stringify(editor.getEditorState().toJSON()),
		);

		// Assert

		const saved = editor
			.parseEditorState(json)
			.read(() => $getRoot().getTextContent());
		expect(saved).toBe(String.raw`Use {{\{\{Vec\:\:std\}\}}}`);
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

	it("Should save a cloze whose hint is still ... as written without one when saved", () => {
		// Arrange

		const editor = renderEditor();
		write(editor, "In {{Paris::...}} and {{Rome::city}}");

		// Act

		const json = toPlainSyntax(
			JSON.stringify(editor.getEditorState().toJSON()),
		);

		// Assert

		const saved = editor
			.parseEditorState(json)
			.read(() => $getRoot().getTextContent());
		expect(saved).toBe("In {{Paris}} and {{Rome::city}}");
	});

	it("Should read an answer's escaped :: as its own when the answer is shown again", async () => {
		// Arrange

		const { editor, setHidden } = renderToggleable(true);
		write(editor, String.raw`Use {{std\:\:vector}}`);
		const askedText = readText(editor);

		// Act

		await act(async () => setHidden(false));

		// Assert

		expect(askedText).toBe(String.raw`Use {{std\:\:vector::...}}`);
		expect(readText(editor)).toBe(String.raw`Use {{std\:\:vector}}`);
	});

	it("Should undo text composed outside a hint when an IME composition ends while the answer is hidden", () => {
		// Arrange

		vi.useFakeTimers();
		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now", node => node.select(1, 1));
		const root = editor.getRootElement()!;

		// Act

		act(() => {
			root.dispatchEvent(new CompositionEvent("compositionstart"));
			editor.update(
				() =>
					$getRoot()
						.getAllTextNodes()[0]
						.select(1, 1)
						.insertText("x"),
				{
					discrete: true,
				},
			);
			root.dispatchEvent(new CompositionEvent("compositionend"));
			vi.runAllTimers();
		});
		vi.useRealTimers();

		// Assert

		expect(readText(editor)).toBe("In {{Paris::city}} now");
	});

	it("Should keep the ... and add what's typed when typing into it", () => {
		// Arrange

		const editor = renderEditor();
		write(editor, "In {{Paris::...}} now");

		// Act

		act(() =>
			editor.update(
				() => {
					const hint = $getRoot()
						.getAllTextNodes()
						.find(node => node.getTextContent() === "...")!;
					hint.select(3, 3);
					$getSelection()!.insertText("c");
				},
				{ discrete: true },
			),
		);

		// Assert

		expect(readText(editor)).toBe("In {{Paris::...c}} now");
	});

	it("Should leave the text unmarked when its braces aren't closed", () => {
		// Arrange

		const editor = renderEditor();

		// Act

		write(editor, "In {{Paris now");

		// Assert

		expect(readParts(editor)).toEqual([["In {{Paris now", null]]);
	});

	it("Should let typing into the hint through and stop it elsewhere when the answer is hidden", () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now");
		const reached: string[] = [];
		editor.registerCommand(
			CONTROLLED_TEXT_INSERTION_COMMAND,
			() => {
				reached.push(
					editor.getEditorState().read(() => {
						const selection = $getSelection();
						return $isRangeSelection(selection)
							? selection.anchor.getNode().getTextContent()
							: "";
					}),
				);
				return false;
			},
			COMMAND_PRIORITY_HIGH,
		);
		const typeIn = (text: string) => {
			act(() =>
				editor.update(
					() =>
						$getRoot()
							.getAllTextNodes()
							.find(node => node.getTextContent() === text)!
							.select(1, 1),
					{ discrete: true },
				),
			);
			editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, "x");
		};

		// Act

		typeIn("Paris");
		typeIn("city");
		typeIn(" now");

		// Assert

		expect(reached).toEqual(["city"]);
	});

	it("Should stop the browser typing outside a hint but not in it when the answer is hidden", () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now");
		const typeIn = (text: string) => {
			act(() =>
				editor.update(
					() =>
						$getRoot()
							.getAllTextNodes()
							.find(node => node.getTextContent() === text)!
							.select(1, 1),
					{ discrete: true },
				),
			);
			const event = new InputEvent("beforeinput", {
				inputType: "insertText",
				data: "x",
				cancelable: true,
				bubbles: true,
			});
			editor.getRootElement()!.dispatchEvent(event);
			return event.defaultPrevented;
		};

		// Act

		const prevented = ["In ", "Paris", "city"].map(typeIn);

		// Assert

		expect(prevented).toEqual([true, true, false]);
	});

	it("Should say why when typing outside a hint is refused while the answer is hidden", () => {
		// Arrange

		const editor = renderEditor(true);
		write(editor, "In {{Paris::city}} now");
		act(() =>
			editor.update(() => $getRoot().getAllTextNodes()[0].select(1, 1), {
				discrete: true,
			}),
		);

		// Act

		act(() => {
			editor.getRootElement()!.dispatchEvent(
				new InputEvent("beforeinput", {
					inputType: "insertText",
					data: "x",
					cancelable: true,
					bubbles: true,
				}),
			);
		});

		// Assert

		expect(screen.getByRole("status")).toHaveTextContent(
			"Only a cloze's hint can be edited while the card is asked",
		);
	});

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

		const answer = editor
			.getRootElement()!
			.querySelectorAll("[data-cloze-part-hidden]");
		expect(
			Array.from(answer).some(element => element.textContent === "Paris"),
		).toBe(true);
	});

	it("Should read a cloze through a highlight over its braces when it's asked", () => {
		// Arrange

		const editor = renderListEditor(true);

		// Act

		act(() =>
			editor.update(
				() => {
					const highlight = $createHighlightNode(
						["extract-1"],
						"yellow",
					);
					highlight.append($createTextNode("in {{Paris}}"));
					$getRoot()
						.clear()
						.append($createParagraphNode().append(highlight));
				},
				{ discrete: true },
			),
		);

		// Assert

		const hidden = Array.from(
			editor
				.getRootElement()!
				.querySelectorAll("[data-cloze-part-hidden]"),
		).map(element => element.textContent);
		expect(hidden).toContain("Paris");
	});
});
