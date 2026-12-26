import { useEffect } from "react";
import { act, fireEvent } from "@testing-library/react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
	$createParagraphNode,
	$createRangeSelection,
	$createTextNode,
	KEY_ENTER_COMMAND,
	$getRoot,
	$getSelection,
	$setSelection,
	$isTextNode,
	COMMAND_PRIORITY_LOW,
	LexicalEditor,
} from "lexical";
import { $dfs } from "@lexical/utils";
import CollectSplitPlugin from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/CollectSplitPlugin";
import ExtractReadPointPlugin from "../../../../../../features/ElementViewer/LearningAssetView/plugins/readPoint/ExtractReadPointPlugin";
import CollectProvider from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/CollectProvider";
import { COLLECT_SELECTION_COMMAND } from "../../../../../../features/ElementViewer/collect/collectCommands";
import {
	ReaderCore,
	ReaderCoreContext,
	SplitContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import {
	$createEquationNode,
	EquationNode,
} from "../../../../../../components/Editor/plugins/EquationPlugin/EquationNode";
import { HighlightPlugin } from "../../../../../../components/Editor/plugins/HighlightPlugin/HighlightPlugin";
import {
	$isHighlightNode,
	HighlightNode,
} from "../../../../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import {
	CREATE_HIGHLIGHT_COMMAND,
	HIGHLIGHT_CREATED_COMMAND,
	HighlightCreatedPayload,
} from "../../../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { SearchHighlightRegistry } from "../../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";
import { setupStore } from "../../../../../../stores/store";
import {
	collectedPiecesCommitted,
	pieceCollected,
} from "../../../../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPieces } from "../../../../../../stores/collectedPieces/collectedPiecesSelectors";
import {
	highlightEditsFor,
	savePendingSourceEdits,
} from "../../../../../../features/ElementViewer/utils/pendingSourceEdits";
import { CollectedPiece } from "../../../../../../types/elements/collectedPiece";

const { recordReadPoint } = vi.hoisted(() => ({ recordReadPoint: vi.fn() }));
vi.mock(
	"../../../../../../features/ElementViewer/readPoint/readPointContext",
	() => ({ useRecordExtractReadPoint: () => recordReadPoint }),
);

const SEQ = 3;
const TEXT = "Hello brave world";
const CORE = {
	learningAssetId: "asset-1",
	splits: [{ seq: SEQ, charCount: TEXT.length, blockCount: 1 }],
	keepMounted: () => {},
	onSplitSaved: () => () => {},
	hasSplitFailedToLoad: () => false,
	navigate: () => {},
} as unknown as ReaderCore;

function EditorCapture({
	onReady,
}: {
	onReady: (editor: LexicalEditor) => void;
}) {
	const [editor] = useLexicalComposerContext();
	useEffect(() => onReady(editor), [editor, onReady]);
	return null;
}

function renderSplit(store = setupStore()) {
	let editor!: LexicalEditor;
	renderWithProviders(
		<LexicalComposer
			initialConfig={{
				namespace: "collect-test",
				nodes: [HighlightNode, EquationNode],
				onError: error => {
					throw error;
				},
			}}>
			<RichTextPlugin
				contentEditable={<ContentEditable />}
				ErrorBoundary={LexicalErrorBoundary}
			/>
			<HighlightPlugin />
			<ReaderCoreContext value={CORE}>
				<CollectProvider>
					<SplitContext value={SEQ}>
						<ExtractReadPointPlugin />
						<CollectSplitPlugin />
					</SplitContext>
				</CollectProvider>
			</ReaderCoreContext>
			<EditorCapture
				onReady={instance => {
					editor = instance;
				}}
			/>
		</LexicalComposer>,
		{ store },
	);
	act(() => {
		editor.update(
			() => {
				const paragraph = $createParagraphNode();
				paragraph.append($createTextNode(TEXT));
				$getRoot().clear().append(paragraph);
			},
			{ discrete: true },
		);
	});
	return { editor, store };
}

function select(editor: LexicalEditor, start: number, end: number) {
	editor.update(
		() => {
			const text = $getRoot().getFirstDescendant();
			if (!$isTextNode(text)) throw new Error("Expected text");
			const selection = $createRangeSelection();
			selection.anchor.set(text.getKey(), start, "text");
			selection.focus.set(text.getKey(), end, "text");
			$setSelection(selection);
		},
		{ discrete: true },
	);
}

function highlightedTexts(editor: LexicalEditor, id: string): string[] {
	return editor.getEditorState().read(() =>
		$dfs()
			.map(({ node }) => node)
			.filter(
				node => $isHighlightNode(node) && node.getHighlightId() === id,
			)
			.map(node => node.getTextContent()),
	);
}

function textPiece(start: number, end: number, text: string): CollectedPiece {
	return {
		id: "piece-1",
		preview: text,
		content: "",
		source: {
			kind: "text",
			seq: SEQ,
			start,
			end,
			text,
			before: TEXT.slice(0, start),
			after: `${TEXT.slice(end)}\n`,
		},
	};
}

/** Makes `pieces` the extract "extract-1", as `useCollectedPieces` does. */
function commit(
	store: ReturnType<typeof setupStore>,
	pieces: CollectedPiece[],
) {
	savePendingSourceEdits(
		CORE.learningAssetId,
		highlightEditsFor("extract-1", pieces),
	);
	store.dispatch(
		collectedPiecesCommitted({
			elementId: { type: "learningAsset", id: "source" },
			extractId: "extract-1",
			pieces,
			pdfHighlights: [],
		}),
	);
}

describe("CollectSplitPlugin", () => {
	beforeEach(() => {
		localStorage.clear();
		recordReadPoint.mockReset();
	});

	it.each([
		{ from: 0, to: 2, text: "so that \uFFFC", scenario: "ends with" },
		{ from: 1, to: 3, text: "\uFFFC holds", scenario: "starts with" },
		{ from: 1, to: 2, text: "\uFFFC", scenario: "is only" },
	])(
		"Should collect the selection when it $scenario an equation",
		async ({ from, to, text }) => {
			// Arrange

			const { editor, store } = renderSplit();
			editor.update(
				() => {
					const paragraph = $createParagraphNode().append(
						$createTextNode("so that "),
						$createEquationNode("E=mc", false),
						$createTextNode(" holds"),
					);
					$getRoot().clear().append(paragraph);
					const selection = $createRangeSelection();
					selection.anchor.set(paragraph.getKey(), from, "element");
					selection.focus.set(paragraph.getKey(), to, "element");
					$setSelection(selection);
				},
				{ discrete: true },
			);

			// Act

			await act(async () => {
				editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
			});

			// Assert

			const [piece] = selectCollectedPieces(store.getState());
			expect(piece.source).toMatchObject({ text });
			expect(piece.content).toContain("E=mc");
			expect(piece.preview).toContain("E=mc");
		},
	);

	it("Should not break the line when the create shortcut is pressed", () => {
		// Arrange

		const { editor, store } = renderSplit();
		act(() => {
			store.dispatch(pieceCollected(textPiece(6, 11, "brave")));
		});
		const entered = vi.fn(() => false);
		editor.registerCommand(
			KEY_ENTER_COMMAND,
			entered,
			COMMAND_PRIORITY_LOW,
		);

		// Act

		fireEvent.keyDown(editor.getRootElement()!, {
			key: "Enter",
			ctrlKey: true,
			shiftKey: true,
		});

		// Assert

		expect(entered).not.toHaveBeenCalled();
	});

	it("Should collect the trimmed selection with its place in the split when asked to", async () => {
		// Arrange

		const { editor, store } = renderSplit();
		select(editor, 5, 12);

		// Act

		await act(async () => {
			editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
		});

		// Assert

		const [piece] = selectCollectedPieces(store.getState());
		expect(piece.source).toEqual({
			kind: "text",
			seq: SEQ,
			start: 6,
			end: 11,
			text: "brave",
			before: "Hello ",
			after: " world\n",
		});
		expect(piece.preview).toBe("brave");
		expect(piece.content).toContain("brave");
		// Still selected as it was, which keeps the menu open and in place.
		const selected = editor
			.getEditorState()
			.read(() => $getSelection()?.getTextContent());
		expect(selected).toBe(" brave ");
	});

	it("Should highlight its pieces as the extract without making another when the extract is created", () => {
		// Arrange

		const { editor, store } = renderSplit();
		const created: HighlightCreatedPayload[] = [];
		editor.registerCommand(
			HIGHLIGHT_CREATED_COMMAND,
			payload => {
				created.push(payload);
				return false;
			},
			COMMAND_PRIORITY_LOW,
		);
		const piece = textPiece(6, 11, "brave");
		store.dispatch(pieceCollected(piece));

		// Act

		act(() => {
			commit(store, [piece]);
		});

		// Assert

		expect(highlightedTexts(editor, "extract-1")).toEqual(["brave"]);
		expect(created).toMatchObject([
			{ id: "extract-1", existingElement: true },
		]);
	});

	it.each([
		{
			from: 0,
			to: 2,
			highlighted: "so that $E=mc$",
			scenario: "ends with",
		},
		{
			from: 1,
			to: 3,
			highlighted: "$E=mc$ holds",
			scenario: "starts with",
		},
		{ from: 1, to: 2, highlighted: "$E=mc$", scenario: "is only" },
	])(
		"Should highlight the collected piece when it $scenario an equation",
		async ({ from, to, highlighted }) => {
			// Arrange

			const { editor, store } = renderSplit();
			act(() =>
				editor.update(
					() => {
						const paragraph = $createParagraphNode().append(
							$createTextNode("so that "),
							$createEquationNode("E=mc", false),
							$createTextNode(" holds"),
						);
						$getRoot().clear().append(paragraph);
						const selection = $createRangeSelection();
						selection.anchor.set(
							paragraph.getKey(),
							from,
							"element",
						);
						selection.focus.set(paragraph.getKey(), to, "element");
						$setSelection(selection);
					},
					{ discrete: true },
				),
			);
			await act(async () => {
				editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
			});

			// Act

			act(() => commit(store, selectCollectedPieces(store.getState())));

			// Assert

			expect(highlightedTexts(editor, "extract-1").join("")).toBe(
				highlighted,
			);
		},
	);

	it.each([
		{ backward: false, direction: "forwards" },
		{ backward: true, direction: "backwards" },
	])(
		"Should move the read point to the block the piece ends in when a selection dragged $direction is collected",
		async ({ backward }) => {
			// Arrange

			const { editor } = renderSplit();
			act(() =>
				editor.update(
					() => {
						const texts = ["One", "Two", "Three"].map(text =>
							$createTextNode(text),
						);
						$getRoot()
							.clear()
							.append(
								...texts.map(text =>
									$createParagraphNode().append(text),
								),
							);
						const selection = $createRangeSelection();
						const [start, end] = backward
							? [selection.focus, selection.anchor]
							: [selection.anchor, selection.focus];
						start.set(texts[0].getKey(), 0, "text");
						end.set(texts[1].getKey(), 3, "text");
						$setSelection(selection);
					},
					{ discrete: true },
				),
			);

			// Act

			await act(async () => {
				editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
			});

			// Assert

			expect(recordReadPoint).toHaveBeenCalledExactlyOnceWith(SEQ, 1);
		},
	);

	it("Should move the read point when an ordinary extract is made", () => {
		// Arrange

		const { editor } = renderSplit();
		select(editor, 6, 11);

		// Act

		act(() => {
			editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, "yellow");
		});

		// Assert

		expect(recordReadPoint).toHaveBeenCalledExactlyOnceWith(SEQ, 0);
	});

	it("Should leave the read point where it is when the pieces become an extract", () => {
		// Arrange

		const { editor, store } = renderSplit();

		// Act

		act(() => commit(store, [textPiece(6, 11, "brave")]));

		// Assert

		expect(highlightedTexts(editor, "extract-1")).toEqual(["brave"]);
		expect(recordReadPoint).not.toHaveBeenCalled();
	});

	it("Should outline the piece over its equation when that's all it is", async () => {
		// Arrange

		const setAll = vi.spyOn(SearchHighlightRegistry.prototype, "setAll");
		const { editor } = renderSplit();
		act(() =>
			editor.update(
				() => {
					const paragraph = $createParagraphNode().append(
						$createTextNode("so that "),
						$createEquationNode("E=mc", false),
						$createTextNode(" holds"),
					);
					$getRoot().clear().append(paragraph);
					const selection = $createRangeSelection();
					selection.anchor.set(paragraph.getKey(), 1, "element");
					selection.focus.set(paragraph.getKey(), 2, "element");
					$setSelection(selection);
				},
				{ discrete: true },
			),
		);

		// Act

		await act(async () => {
			editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
		});

		// Assert

		const [range] = setAll.mock.lastCall![1];
		const covered = range!.cloneContents();
		expect(covered.querySelector(".katex")).not.toBeNull();
		expect(covered.textContent).not.toMatch(/so that|holds/);
		setAll.mockRestore();
	});

	it("Should highlight the piece where it is now when text before it was edited", () => {
		// Arrange

		const { editor, store } = renderSplit();
		const piece = textPiece(6, 11, "brave");
		act(() => {
			store.dispatch(pieceCollected(piece));
			editor.update(
				() => {
					$getRoot()
						.getFirstChildOrThrow()
						.insertBefore(
							$createParagraphNode().append(
								$createTextNode("A brave start"),
							),
						);
				},
				{ discrete: true },
			);
		});

		// Act

		act(() => commit(store, [piece]));

		// Assert

		expect(highlightedTexts(editor, "extract-1")).toEqual(["brave"]);
		const blocks = editor.getEditorState().read(() =>
			$dfs()
				.map(({ node }) => node)
				.filter($isHighlightNode)
				.map(node => node.getTopLevelElementOrThrow().getTextContent()),
		);
		expect(blocks).toEqual([TEXT]);
	});

	it("Should leave the text alone when it changed since the piece was collected", () => {
		// Arrange

		const { editor, store } = renderSplit();

		// Act

		act(() => {
			commit(store, [textPiece(6, 11, "other")]);
		});

		// Assert

		expect(highlightedTexts(editor, "extract-1")).toEqual([]);
	});

	it("Should leave pieces of other splits alone when the extract is created", () => {
		// Arrange

		const { editor, store } = renderSplit();
		const piece = textPiece(6, 11, "brave");

		// Act

		act(() => {
			commit(store, [
				{
					...piece,
					source: {
						...piece.source,
						seq: SEQ + 1,
					} as CollectedPiece["source"],
				},
			]);
		});

		// Assert

		expect(highlightedTexts(editor, "extract-1")).toEqual([]);
	});
});
