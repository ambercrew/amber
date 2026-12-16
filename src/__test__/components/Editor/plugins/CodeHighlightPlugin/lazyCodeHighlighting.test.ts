import { buildEditorFromExtensions } from "@lexical/extension";
import { HistoryExtension } from "@lexical/history";
import { $createCodeNode, $isCodeNode } from "@lexical/code-core";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	configExtension,
	defineExtension,
	HISTORY_MERGE_TAG,
	HISTORY_PUSH_TAG,
	type LexicalEditor,
	REDO_COMMAND,
	SKIP_DOM_SELECTION_TAG,
	SKIP_SCROLL_INTO_VIEW_TAG,
	UNDO_COMMAND,
} from "lexical";
import { CodeHighlightExtension } from "../../../../../components/Editor/plugins/CodeHighlightPlugin/CodeHighlightExtension";

const observers: FakeObserver[] = [];

/** Observes until the test scrolls an element near the view. */
class FakeObserver {
	readonly targets = new Set<Element>();
	constructor(
		private readonly callback: (
			entries: Partial<IntersectionObserverEntry>[],
		) => void,
		readonly options: IntersectionObserverInit,
	) {
		observers.push(this);
	}
	observe(target: Element) {
		this.targets.add(target);
	}
	unobserve(target: Element) {
		this.targets.delete(target);
	}
	disconnect() {
		this.targets.clear();
	}
	scrollNear(target: Element) {
		if (this.targets.has(target))
			this.callback([{ isIntersecting: true, target }]);
	}
}

const latestObserver = () => observers[observers.length - 1];

// Longer than what's highlighted at once, so it always waits for the view.
const LONG_CODE = "let value = 1;\n".repeat(400);

let scroller: HTMLElement;

function buildEditor(...blocks: string[]): LexicalEditor {
	const editor = buildEditorFromExtensions(
		defineExtension({
			name: "test",
			dependencies: [
				HistoryExtension,
				configExtension(CodeHighlightExtension, { lazy: true }),
			],
			$initialEditorState: () => {
				$getRoot().append(
					$createParagraphNode().append($createTextNode("Intro")),
					...blocks.map(code =>
						$createCodeNode("javascript").append(
							$createTextNode(code),
						),
					),
				);
			},
			onError: error => {
				throw error;
			},
		}),
	);
	const root = document.createElement("div");
	root.contentEditable = "true";
	scroller.append(root);
	editor.setRootElement(root);
	return editor;
}

/** Whether each code block has been highlighted. */
function highlighted(editor: LexicalEditor): boolean[] {
	return editor.getEditorState().read(() =>
		$getRoot()
			.getChildren()
			.filter($isCodeNode)
			.map(code => code.getStyle() !== ""),
	);
}

function scrollNear(editor: LexicalEditor, index: number) {
	const block = editor.getRootElement()!.querySelectorAll("code")[index];
	latestObserver().scrollNear(block);
}

describe("lazy code highlighting", () => {
	beforeEach(() => {
		observers.length = 0;
		vi.stubGlobal("IntersectionObserver", FakeObserver);
		scroller = document.createElement("div");
		scroller.style.overflowY = "auto";
		document.body.append(scroller);
	});
	afterEach(() => {
		scroller.remove();
		vi.unstubAllGlobals();
	});

	it("Should highlight only the block scrolled near when the code is long", async () => {
		// Arrange

		const editor = buildEditor(LONG_CODE, LONG_CODE);

		// Act

		scrollNear(editor, 1);

		// Assert

		await vi.waitFor(() =>
			expect(highlighted(editor)).toEqual([false, true]),
		);
		expect(latestObserver().options.root).toBe(scroller);
	});

	it("Should highlight short code without waiting for the view when the editor opens", async () => {
		// Arrange & Act

		const editor = buildEditor("let a = 1;", LONG_CODE);

		// Assert

		await vi.waitFor(() =>
			expect(highlighted(editor)).toEqual([true, false]),
		);
	});

	it.each([
		{ focused: false, scenario: "the focus is in another field" },
		{ focused: true, scenario: "the caret is in the editor" },
	])(
		"Should not scroll, take the focus or count as an edit when $scenario",
		async ({ focused }) => {
			// Arrange

			const editor = buildEditor(LONG_CODE);
			const field = document.createElement("input");
			scroller.append(field);
			editor.update(() => $getRoot().selectStart(), { discrete: true });
			const root = editor.getRootElement()!;
			root.tabIndex = 0;
			(focused ? root : field).focus();
			const updates: Set<string>[] = [];
			editor.registerUpdateListener(({ tags }) => {
				updates.push(tags);
			});

			// Act

			scrollNear(editor, 0);
			await vi.waitFor(() => expect(highlighted(editor)).toEqual([true]));

			// Assert

			for (const tags of updates) {
				expect(tags).toContain(HISTORY_MERGE_TAG);
				expect(tags).toContain(SKIP_SCROLL_INTO_VIEW_TAG);
				// jsdom doesn't move the focus with the selection as browsers do, so the tag stands in for it.
				expect(tags.has(SKIP_DOM_SELECTION_TAG)).toBe(!focused);
			}
			expect(updates.length).toBeGreaterThan(0);
		},
	);

	it("Should keep the block highlighted and the redo available when an edit from before it was is undone", async () => {
		// Arrange

		const editor = buildEditor(LONG_CODE);
		const intro = () =>
			editor
				.getEditorState()
				.read(() => $getRoot().getFirstChild()!.getTextContent());
		editor.update(
			() => {
				$getRoot()
					.getFirstChildOrThrow()
					.replace(
						$createParagraphNode().append($createTextNode("New")),
					);
			},
			{ discrete: true, tag: HISTORY_PUSH_TAG },
		);
		scrollNear(editor, 0);
		await vi.waitFor(() => expect(highlighted(editor)).toEqual([true]));

		// Act

		editor.dispatchCommand(UNDO_COMMAND, undefined);

		// Assert

		await vi.waitFor(() => {
			expect(intro()).toBe("Intro");
			expect(highlighted(editor)).toEqual([true]);
		});
		editor.dispatchCommand(REDO_COMMAND, undefined);
		await vi.waitFor(() => expect(intro()).toBe("New"));
	});

	it("Should stop observing when the editor is disposed of", () => {
		// Arrange

		const editor = buildEditor(LONG_CODE);

		// Act

		editor.setRootElement(null);

		// Assert

		expect(observers.every(({ targets }) => targets.size === 0)).toBe(true);
	});
});
