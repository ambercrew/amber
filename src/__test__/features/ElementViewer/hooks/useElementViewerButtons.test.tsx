import { PropsWithChildren } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { addListener } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import {
	$createParagraphNode,
	$createRangeSelection,
	$createTextNode,
	$getRoot,
	$getSelection,
	$isElementNode,
	$isRangeSelection,
	$isTextNode,
	$setSelection,
	COMMAND_PRIORITY_EDITOR,
	createEditor,
	LexicalEditor,
	LexicalNode,
	RangeSelection,
	TextNode,
} from "lexical";
import { type MantineColor } from "@mantine/core";
import {
	$createHighlightNode,
	HighlightNode,
} from "../../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { useElementViewerButtons } from "../../../../features/ElementViewer/hooks/useElementViewerButtons";
import { FloatingMenuButton } from "../../../../components/Editor/plugins/FloatingMenuPlugin";
import { COLLECT_SELECTION_COMMAND } from "../../../../features/ElementViewer/collect/collectCommands";
import { runReadingCommand } from "../../../../commands/readingCommands";
import {
	collectionOpened,
	highlightRemovalReadyChanged,
} from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { setupStore } from "../../../../stores/store";
import SettingsDto from "../../../../api/settings/dto/settingsDto";
import type { trashElementAction } from "../../../../stores/trash/trashActions";
import { setTree } from "../../../../stores/elements/elementsReducer";
import { NodeDto } from "../../../../api/elements/dto/nodeDto";
import { ElementId } from "../../../../types/elements/elementId";

const { mockNavigate, mockTrashElementAction } = vi.hoisted(() => ({
	mockNavigate: vi.fn(),
	mockTrashElementAction: vi.fn<typeof trashElementAction>(
		() => async () => true,
	),
}));

import { CONVERT_SNIPPET_TO_CARDS_PROMPT } from "../../../../features/Ai/utils/aiPrompts";

vi.mock(
	import("../../../../stores/trash/trashActions"),
	async importOriginal => {
		const actual = await importOriginal();
		return { ...actual, trashElementAction: mockTrashElementAction };
	},
);

vi.mock(import("react-router"), async importOriginal => {
	const actual = await importOriginal();
	return { ...actual, useNavigate: () => mockNavigate };
});

const BASE_SETTINGS: SettingsDto = {
	baseDatabaseDirectory: "/home/user/amber",
	theme: "Light",
	font: { type: "systemDefault" },
	fontHeadings: { type: "systemDefault" },
	fontMonospace: { type: "systemDefault" },
	zoomPercentage: 100,
	lineWidth: "Narrow",
	autoSync: true,
	spellCheck: true,
	trashRetentionDays: 30,
	enableAi: false,
	aiProvider: "ollama",
	aiProviders: {
		ollama: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		openAI: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		anthropic: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		antigravity: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		openRouter: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		gemini: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		chatGpt: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
		claudeCode: {
			modelName: null,
			isAvailable: true,
			apiKeyIsSet: false,
			account: null,
		},
	},
};

interface Segment {
	text: string;
	highlight?: { id: string; color: MantineColor };
}

function makeTreeNode(elementId: ElementId): NodeDto {
	return {
		meta: { elementId, name: elementId.id, position: "a" },
		children: { folders: [], learningAssets: [], extracts: [], cards: [] },
	};
}

const SOURCE: ElementId = { type: "learningAsset", id: "source" };

/** `SOURCE` is open, in a view that can remove its highlights. */
function makeStore(enableAi = false, existing: ElementId[] = []) {
	const store = setupStore({
		settings: { settings: { ...BASE_SETTINGS, enableAi } },
		elements: {
			tree: existing.map(makeTreeNode),
			isLoading: false,
			error: null,
			currentElement: null,
			zoomOwnedByCurrentView: false,
		},
	});
	store.dispatch(collectionOpened({ elementId: SOURCE, saved: [] }));
	store.dispatch(highlightRemovalReadyChanged(true));
	return store;
}

function makeWrapper(store: ReturnType<typeof makeStore>) {
	return function Wrapper({ children }: PropsWithChildren) {
		return (
			<MemoryRouter>
				<Provider store={store}>{children}</Provider>
			</MemoryRouter>
		);
	};
}

function renderViewerButtons(
	store: ReturnType<typeof makeStore> = makeStore(),
	source = SOURCE,
) {
	return renderHook(() => useElementViewerButtons(source), {
		wrapper: makeWrapper(store),
	}).result;
}

/** The highlights the open view is asked to remove, as they come in. */
function trackRemovals(store: ReturnType<typeof makeStore>): string[][] {
	const removals: string[][] = [];
	store.dispatch(
		addListener({
			actionCreator: runReadingCommand,
			effect: ({ payload }) => {
				if (payload.type === "remove-highlights")
					removals.push(payload.highlightIds);
			},
		}),
	);
	return removals;
}

function renderButtons(store: ReturnType<typeof makeStore> = makeStore()) {
	return renderViewerButtons(store).current.buttons;
}

function findButton(
	buttons: ReturnType<typeof renderButtons>,
	name: string,
): FloatingMenuButton {
	const button = buttons.find(
		(b): b is FloatingMenuButton => !("divider" in b) && b.name === name,
	);
	if (!button) throw new Error(`Button "${name}" not found`);
	return button;
}

function getButton(
	name: string,
	store: ReturnType<typeof makeStore> = makeStore(),
): FloatingMenuButton {
	return findButton(renderButtons(store), name);
}

function createTestEditor(): LexicalEditor {
	return createEditor({
		namespace: "test",
		nodes: [HighlightNode],
		onError: error => {
			throw error;
		},
	});
}

function setContent(editor: LexicalEditor, segments: Segment[]) {
	editor.update(
		() => {
			const root = $getRoot();
			root.clear();
			const paragraph = $createParagraphNode();
			for (const segment of segments) {
				if (segment.highlight) {
					const mark = $createHighlightNode(
						[segment.highlight.id],
						segment.highlight.color,
					);
					mark.append($createTextNode(segment.text));
					paragraph.append(mark);
				} else {
					paragraph.append($createTextNode(segment.text));
				}
			}
			root.append(paragraph);
		},
		{ discrete: true },
	);
}

function getInnerTextNode(node: LexicalNode | null): TextNode {
	if ($isTextNode(node)) return node;
	if ($isElementNode(node)) {
		const child = node.getFirstChild();
		if ($isTextNode(child)) return child;
	}
	throw new Error("Expected a text node");
}

function selectSegments(
	editor: LexicalEditor,
	startIndex: number,
	endIndex: number,
) {
	editor.update(
		() => {
			const paragraph = $getRoot().getFirstChild();
			if (!$isElementNode(paragraph))
				throw new Error("Expected paragraph");
			const startNode = getInnerTextNode(
				paragraph.getChildAtIndex(startIndex),
			);
			const endNode = getInnerTextNode(
				paragraph.getChildAtIndex(endIndex),
			);
			const selection = $createRangeSelection();
			selection.anchor.set(startNode.getKey(), 0, "text");
			selection.focus.set(
				endNode.getKey(),
				endNode.getTextContent().length,
				"text",
			);
			$setSelection(selection);
		},
		{ discrete: true },
	);
}

function withSelection<T>(
	editor: LexicalEditor,
	fn: (selection: RangeSelection) => T,
): T {
	let result: T | undefined;
	editor.getEditorState().read(() => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection))
			throw new Error("No range selection");
		result = fn(selection);
	});
	return result as T;
}

describe("useElementViewerButtons", () => {
	it("Should ask the editor to collect its selection when Collect is clicked", () => {
		// Arrange
		const { result } = renderHook(() => useElementViewerButtons(SOURCE), {
			wrapper: makeWrapper(makeStore()),
		});
		const button = result.current.buttons.find(
			item => item.name === "collect",
		) as FloatingMenuButton;
		const editor = createTestEditor();
		const collected = vi.fn(() => true);
		editor.registerCommand(
			COLLECT_SELECTION_COMMAND,
			collected,
			COMMAND_PRIORITY_EDITOR,
		);

		// Act
		button.onClick(editor, false, vi.fn());

		// Assert
		expect(collected).toHaveBeenCalledTimes(1);
	});

	afterEach(() => {
		mockNavigate.mockReset();
		mockTrashElementAction.mockClear();
	});

	describe("extract button", () => {
		it("Should have no isVisible restriction when button is extract", () => {
			// Arrange

			const button = getButton("extract");

			// Assert

			expect(button.isVisible).toBeUndefined();
		});

		it("Should dispatch CREATE_HIGHLIGHT_COMMAND with yellow when clicked", () => {
			// Arrange

			const button = getButton("extract");
			const editor = createTestEditor();
			let capturedColor: MantineColor | null = null;
			editor.registerCommand(
				CREATE_HIGHLIGHT_COMMAND,
				color => {
					capturedColor =
						typeof color === "string" ? color : color.color;
					return true;
				},
				COMMAND_PRIORITY_EDITOR,
			);

			// Act

			button.onClick(editor, false, vi.fn());

			// Assert

			expect(capturedColor).toBe("yellow");
		});
	});

	describe("cloze button", () => {
		it.each([
			[
				"learningAsset",
				"Create a cloze with this paragraph, or the extract it's in",
			],
			["extract", undefined],
			["card", undefined],
		] as const)(
			"Should say what the cloze holds only when the source doesn't give its whole text (%s)",
			(type, expected) => {
				// Arrange & Act

				const { buttons } = renderViewerButtons(makeStore(), {
					type,
					id: "source",
				}).current;

				// Assert

				expect(findButton(buttons, "cloze").tooltip).toBe(expected);
			},
		);

		it("Should have no isVisible restriction when button is cloze", () => {
			// Arrange

			const button = getButton("cloze");

			// Assert

			expect(button.isVisible).toBeUndefined();
		});

		it("Should dispatch CREATE_HIGHLIGHT_COMMAND with blue when clicked", () => {
			// Arrange

			const button = getButton("cloze");
			const editor = createTestEditor();
			let capturedColor: MantineColor | null = null;
			editor.registerCommand(
				CREATE_HIGHLIGHT_COMMAND,
				color => {
					capturedColor =
						typeof color === "string" ? color : color.color;
					return true;
				},
				COMMAND_PRIORITY_EDITOR,
			);

			// Act

			button.onClick(editor, false, vi.fn());

			// Assert

			expect(capturedColor).toBe("blue");
		});
	});

	describe("remove-highlight button", () => {
		function clickRemove(
			result: ReturnType<typeof renderViewerButtons>,
			editor: LexicalEditor,
		) {
			act(() => {
				findButton(result.current.buttons, "remove-highlight").onClick(
					editor,
					false,
					vi.fn(),
				);
			});
		}

		it("Should be disabled when selection has no highlight", () => {
			// Arrange

			const button = getButton("remove-highlight");
			const editor = createTestEditor();
			setContent(editor, [{ text: "Plain text" }]);
			selectSegments(editor, 0, 0);

			// Act

			const isEnabled = withSelection(editor, sel =>
				button.isEnabled!(sel),
			);

			// Assert

			expect(isEnabled).toBe(false);
		});

		it("Should be enabled when selection touches a highlight", () => {
			// Arrange

			const button = getButton("remove-highlight");
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
			]);
			selectSegments(editor, 0, 0);

			// Act

			const isEnabled = withSelection(editor, sel =>
				button.isEnabled!(sel),
			);

			// Assert

			expect(isEnabled).toBe(true);
		});

		it("Should remove the highlight without confirming when no element of the highlight exists", () => {
			// Arrange

			const store = makeStore();
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
			]);
			selectSegments(editor, 0, 0);

			// Act

			clickRemove(result, editor);

			// Assert

			expect(removals).toEqual([["id-1"]]);
			expect(result.current.pendingHighlightRemoval).toBeNull();
			expect(mockTrashElementAction).not.toHaveBeenCalled();
		});

		it("Should ask for confirmation with only existing elements when clicked", () => {
			// Arrange

			const store = makeStore(false, [{ type: "card", id: "id-2" }]);
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
				{ text: " Bravo " },
				{ text: "Charlie", highlight: { id: "id-2", color: "blue" } },
			]);
			selectSegments(editor, 0, 2);

			// Act

			clickRemove(result, editor);

			// Assert

			expect(result.current.pendingHighlightRemoval).toEqual({
				highlightIds: ["id-1", "id-2"],
				elementIds: [{ type: "card", id: "id-2" }],
				underCount: 0,
			});
			expect(removals).toEqual([]);
			expect(mockTrashElementAction).not.toHaveBeenCalled();
		});

		it("Should leave the highlight in place when the removal is cancelled", () => {
			// Arrange

			const store = makeStore(false, [{ type: "extract", id: "id-1" }]);
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
			]);
			selectSegments(editor, 0, 0);
			clickRemove(result, editor);

			// Act

			act(() => result.current.cancelHighlightRemoval());

			// Assert

			expect(result.current.pendingHighlightRemoval).toBeNull();
			expect(removals).toEqual([]);
			expect(mockTrashElementAction).not.toHaveBeenCalled();
		});

		it("Should remove the highlight and trash its extract when confirmed", async () => {
			// Arrange

			const store = makeStore(false, [{ type: "extract", id: "id-1" }]);
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
				{ text: " Bravo " },
				{ text: "Charlie", highlight: { id: "id-1", color: "yellow" } },
				{ text: " Delta " },
				{ text: "Echo", highlight: { id: "id-2", color: "yellow" } },
			]);
			selectSegments(editor, 0, 0);
			clickRemove(result, editor);

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(removals).toEqual([["id-1"]]);
			expect(mockTrashElementAction).toHaveBeenCalledExactlyOnceWith({
				type: "extract",
				id: "id-1",
			});
		});

		it("Should keep the highlight when its extract can't be trashed", async () => {
			// Arrange

			mockTrashElementAction.mockReturnValueOnce(async () => false);
			const store = makeStore(false, [{ type: "extract", id: "id-1" }]);
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
			]);
			selectSegments(editor, 0, 0);
			clickRemove(result, editor);

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(removals).toEqual([]);
		});

		/** An extract highlighted around a cloze whose card is under it, beside another extract. */
		function renderNested() {
			const store = makeStore(false, [{ type: "extract", id: "id-3" }]);
			const extract = makeTreeNode({ type: "extract", id: "id-1" });
			extract.children.cards.push(
				makeTreeNode({ type: "card", id: "id-2" }),
			);
			store.dispatch(
				setTree([...store.getState().elements.tree, extract]),
			);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
				{ text: "Bravo", highlight: { id: "id-2", color: "blue" } },
				{ text: "Charlie", highlight: { id: "id-3", color: "yellow" } },
			]);
			return {
				editor,
				removals: trackRemovals(store),
				result: renderViewerButtons(store),
			};
		}

		it("Should count and remove the highlight of a card under the extract when only the extract's is selected", async () => {
			// Arrange

			const { editor, removals, result } = renderNested();
			selectSegments(editor, 0, 0);
			clickRemove(result, editor);
			const pending = result.current.pendingHighlightRemoval;

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(pending?.underCount).toBe(1);
			expect(removals).toEqual([["id-1", "id-2"]]);
		});

		it("Should trash only the extract when the highlight of a card under it is selected too", async () => {
			// Arrange

			const { editor, result } = renderNested();
			selectSegments(editor, 0, 1);
			clickRemove(result, editor);

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(mockTrashElementAction).toHaveBeenCalledExactlyOnceWith({
				type: "extract",
				id: "id-1",
			});
		});

		it("Should keep the highlight of a card under the extract when the extract can't be trashed", async () => {
			// Arrange

			mockTrashElementAction.mockReturnValueOnce(async () => false);
			const { editor, removals, result } = renderNested();
			selectSegments(editor, 0, 2);
			clickRemove(result, editor);

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(removals).toEqual([["id-3"]]);
		});

		it("Should remove only the trashed extract's highlight when another can't be trashed", async () => {
			// Arrange

			mockTrashElementAction.mockReturnValueOnce(async () => false);
			const store = makeStore(false, [
				{ type: "extract", id: "id-1" },
				{ type: "extract", id: "id-2" },
			]);
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
				{ text: "Bravo", highlight: { id: "id-2", color: "yellow" } },
			]);
			selectSegments(editor, 0, 1);
			clickRemove(result, editor);

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(removals).toEqual([["id-2"]]);
		});

		it("Should trash each existing element once when confirmed after selecting several highlights", async () => {
			// Arrange

			const store = makeStore(false, [
				{ type: "extract", id: "id-1" },
				{ type: "card", id: "id-2" },
			]);
			const removals = trackRemovals(store);
			const result = renderViewerButtons(store);
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
				{ text: "Bravo", highlight: { id: "id-1", color: "yellow" } },
				{ text: "Charlie", highlight: { id: "id-2", color: "blue" } },
			]);
			selectSegments(editor, 0, 2);
			clickRemove(result, editor);

			// Act

			await act(async () => result.current.confirmHighlightRemoval());

			// Assert

			expect(removals).toEqual([["id-1", "id-2"]]);
			expect(mockTrashElementAction.mock.calls).toEqual([
				[{ type: "extract", id: "id-1" }],
				[{ type: "card", id: "id-2" }],
			]);
		});
	});

	describe("open-highlight button", () => {
		it("Should be disabled when selection has no highlight", () => {
			// Arrange

			const button = getButton("open-highlight");
			const editor = createTestEditor();
			setContent(editor, [{ text: "Plain text" }]);
			selectSegments(editor, 0, 0);

			// Act

			const isEnabled = withSelection(editor, sel =>
				button.isEnabled!(sel),
			);

			// Assert

			expect(isEnabled).toBe(false);
		});

		it("Should be enabled when the highlight under selection is an extract", () => {
			// Arrange

			const button = getButton("open-highlight");
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "yellow" } },
			]);
			selectSegments(editor, 0, 0);

			// Act

			const isEnabled = withSelection(editor, sel =>
				button.isEnabled!(sel),
			);

			// Assert

			expect(isEnabled).toBe(true);
		});

		it("Should be enabled when the highlight under selection is a cloze", () => {
			// Arrange

			const button = getButton("open-highlight");
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "id-1", color: "blue" } },
			]);
			selectSegments(editor, 0, 0);

			// Act

			const isEnabled = withSelection(editor, sel =>
				button.isEnabled!(sel),
			);

			// Assert

			expect(isEnabled).toBe(true);
		});

		it("Should navigate to the extract when clicked on an extract highlight", () => {
			// Arrange

			const button = getButton("open-highlight");
			const editor = createTestEditor();
			setContent(editor, [
				{
					text: "Alpha",
					highlight: { id: "extract-id", color: "yellow" },
				},
			]);
			selectSegments(editor, 0, 0);

			// Act

			button.onClick(editor, false, vi.fn());

			// Assert

			expect(mockNavigate).toHaveBeenCalledWith("/extract/extract-id");
		});

		it("Should navigate to the card when clicked on a cloze highlight", () => {
			// Arrange

			const button = getButton("open-highlight");
			const editor = createTestEditor();
			setContent(editor, [
				{ text: "Alpha", highlight: { id: "cloze-id", color: "blue" } },
			]);
			selectSegments(editor, 0, 0);

			// Act

			button.onClick(editor, false, vi.fn());

			// Assert

			expect(mockNavigate).toHaveBeenCalledWith("/card/cloze-id");
		});
	});

	describe("add-ai-context button", () => {
		it("Should not be present when AI is disabled", () => {
			// Arrange

			const buttons = renderButtons(makeStore(false));

			// Assert

			expect(
				buttons.some(
					b => !("divider" in b) && b.name === "add-ai-context",
				),
			).toBe(false);
		});

		it("Should be present when AI is enabled", () => {
			// Arrange

			const buttons = renderButtons(makeStore(true));

			// Assert

			expect(
				buttons.some(
					b => !("divider" in b) && b.name === "add-ai-context",
				),
			).toBe(true);
		});

		it("Should add the selected text as a context snippet and keep the menu open when clicked", () => {
			// Arrange

			const store = makeStore(true);
			const button = getButton("add-ai-context", store);
			const editor = createTestEditor();
			setContent(editor, [{ text: "Selected passage" }]);
			selectSegments(editor, 0, 0);
			const closeMenu = vi.fn();

			// Act

			button.onClick(editor, false, closeMenu);

			// Assert

			expect(store.getState().ai.snippets).toEqual([
				expect.objectContaining({ text: "Selected passage" }),
			]);
			expect(closeMenu).not.toHaveBeenCalled();
		});

		it("Should add the snippet once when clicked twice", () => {
			// Arrange

			const store = makeStore(true);
			const button = getButton("add-ai-context", store);
			const editor = createTestEditor();
			setContent(editor, [{ text: "Selected passage" }]);
			selectSegments(editor, 0, 0);

			// Act

			button.onClick(editor, false, vi.fn());
			button.onClick(editor, false, vi.fn());

			// Assert

			expect(store.getState().ai.snippets).toHaveLength(1);
		});

		it("Should not add an empty snippet when the selection is blank", () => {
			// Arrange

			const store = makeStore(true);
			const button = getButton("add-ai-context", store);
			const editor = createTestEditor();
			setContent(editor, [{ text: "   " }]);
			selectSegments(editor, 0, 0);
			const closeMenu = vi.fn();

			// Act

			button.onClick(editor, false, closeMenu);

			// Assert

			expect(store.getState().ai.snippets).toEqual([]);
			expect(closeMenu).not.toHaveBeenCalled();
		});
	});
	describe("ai-cards button", () => {
		it("Should not be present when AI is disabled", () => {
			// Arrange

			const buttons = renderButtons(makeStore(false));

			// Assert

			expect(
				buttons.some(b => !("divider" in b) && b.name === "ai-cards"),
			).toBe(false);
		});

		it("Should add the selection as a snippet and ask the AI for cards when clicked", async () => {
			// Arrange

			const store = makeStore(true);
			const button = getButton("ai-cards", store);
			const editor = createTestEditor();
			setContent(editor, [{ text: "Selected passage" }]);
			selectSegments(editor, 0, 0);
			const closeMenu = vi.fn();

			// Act

			button.onClick(editor, false, closeMenu);
			await waitFor(() => expect(closeMenu).toHaveBeenCalled());

			// Assert

			expect(store.getState().ai.snippets).toEqual([
				expect.objectContaining({ text: "Selected passage" }),
			]);
			expect(store.getState().ai.pendingPrompt).toBe(
				CONVERT_SNIPPET_TO_CARDS_PROMPT,
			);
			expect(store.getState().ai.pendingPromptElementId).not.toBeNull();
			expect(closeMenu).toHaveBeenCalledOnce();
		});

		it("Should ask nothing when the selection is blank", async () => {
			// Arrange

			const store = makeStore(true);
			const button = getButton("ai-cards", store);
			const editor = createTestEditor();
			setContent(editor, [{ text: "   " }]);
			selectSegments(editor, 0, 0);
			const closeMenu = vi.fn();

			// Act

			button.onClick(editor, false, closeMenu);
			await act(async () => {});

			// Assert

			expect(store.getState().ai.snippets).toEqual([]);
			expect(store.getState().ai.pendingPrompt).toBeNull();
			expect(closeMenu).not.toHaveBeenCalled();
		});
	});
});
