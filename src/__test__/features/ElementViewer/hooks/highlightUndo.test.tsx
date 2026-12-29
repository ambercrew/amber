import { act, screen } from "@testing-library/react";
import {
	$getRoot,
	getNearestEditorFromDOMNode,
	LexicalEditor,
	PASTE_TAG,
	REDO_COMMAND,
	UNDO_COMMAND,
} from "lexical";
import { notifications } from "@mantine/notifications";
import { markdownToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { FloatingMenuButton } from "../../../../components/Editor/plugins/FloatingMenuPlugin";
import CollectPlugin from "../../../../features/ElementViewer/collect/CollectPlugin";
import { useElementCollect } from "../../../../features/ElementViewer/collect/useElementCollect";
import { loadPendingSourceEdits } from "../../../../features/ElementViewer/utils/pendingSourceEdits";
import { runReadingCommand } from "../../../../commands/readingCommands";
import ElementEditor from "../../../../features/ElementViewer/components/ElementEditor";
import { useCollectedPieces } from "../../../../features/ElementViewer/hooks/useCollectedPieces";
import { useElementViewerButtons } from "../../../../features/ElementViewer/hooks/useElementViewerButtons";
import { useHighlightCreatedHandler } from "../../../../features/ElementViewer/hooks/useHighlightCreatedHandler";
import {
	createCardAction,
	createExtractAction,
} from "../../../../stores/elements/elementsActions";
import {
	restoreElementAction,
	trashElementAction,
} from "../../../../stores/trash/trashActions";
import { setTree } from "../../../../stores/elements/elementsReducer";
import { AppStore } from "../../../../stores/store";
import { newTreeNode } from "../../../../utils/elementTree";
import { ElementId } from "../../../../types/elements/elementId";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../stores/elements/elementsActions"));
vi.mock(import("../../../../stores/trash/trashActions"));
vi.mock("../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

const CONTENT = markdownToLexicalJson("A passage worth keeping");

const SEQS = [0, 1];
const SOURCE: ElementId = { type: "learningAsset", id: "asset" };

type ViewerButtons = ReturnType<typeof useElementViewerButtons>;

function Viewer({
	capture,
	content,
}: {
	capture: (viewer: ViewerButtons) => void;
	content: string;
}) {
	capture(useElementViewerButtons(SOURCE));
	useCollectedPieces(SOURCE);
	const collect = useElementCollect(SOURCE.id, SEQS);
	const onHighlightCreated = useHighlightCreatedHandler(SOURCE);
	return SEQS.map(seq => (
		<ElementEditor
			key={seq}
			initialContent={content}
			buttons={[]}
			onChange={() => Promise.resolve()}
			onHighlightCreated={onHighlightCreated}>
			<CollectPlugin seq={seq} host={collect} />
		</ElementEditor>
	));
}

async function renderEditors(
	capture: (viewer: ViewerButtons) => void = () => {},
	content = CONTENT,
) {
	const { store, unmount } = renderWithProviders(
		<Viewer capture={capture} content={content} />,
	);
	await act(async () => {});
	const editors = screen
		.getAllByLabelText("Rich text editor")
		.map(element => getNearestEditorFromDOMNode(element)!);
	return { store, editors, unmount };
}

async function renderEditor(capture?: (viewer: ViewerButtons) => void) {
	return (await renderEditors(capture)).editors[0];
}

/** Extracts highlighted in both editors, one per block, then removed from both, as by the notification's Undo. */
async function renderRemovedFromBoth(ids = ["shared"], content = CONTENT) {
	const { store, editors } = await renderEditors(undefined, content);
	for (const editor of editors)
		for (const [block, id] of ids.entries())
			await act(async () =>
				editor.update(() => {
					$getRoot().select(block, block + 1);
					editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, {
						id,
						color: "yellow",
					});
				}),
			);
	await act(async () => {
		store.dispatch(
			runReadingCommand({
				type: "remove-highlights",
				highlightIds: ids,
				trashed: ids.map(id => ({ type: "extract", id })),
			}),
		);
	});
	return editors;
}

async function highlight(editor: LexicalEditor, color: string) {
	await act(async () =>
		editor.update(() => {
			$getRoot().select(0, $getRoot().getChildrenSize());
			editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, color);
		}),
	);
}

/** Puts an extract in the element tree, as making it would have, with a card under it if given. */
function addToTree(store: AppStore, extractId: string, cardId?: string) {
	const node = (elementId: ElementId) =>
		newTreeNode({ elementId, name: elementId.id, position: "a" });
	const extract = node({ type: "extract", id: extractId });
	if (cardId) extract.children.cards.push(node({ type: "card", id: cardId }));
	act(() => void store.dispatch(setTree([extract])));
}

function createdExtractId() {
	return vi.mocked(createExtractAction).mock.calls[0][0].id;
}

async function dispatch(editor: LexicalEditor, command: typeof UNDO_COMMAND) {
	await act(async () => void editor.dispatchCommand(command, undefined));
}

function hasHighlight(editor: LexicalEditor) {
	return JSON.stringify(editor.getEditorState()).includes('"highlight"');
}

describe("undoing a highlight", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		vi.mocked(createCardAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		vi.mocked(createExtractAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		vi.mocked(trashElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		vi.mocked(restoreElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
	});

	it.each([
		["extract", "yellow", createExtractAction],
		["card", "blue", createCardAction],
	] as const)(
		"Should trash the %s and restore it when its highlight is undone and redone",
		async (type, color, createAction) => {
			// Arrange

			const editor = await renderEditor();
			await highlight(editor, color);
			const elementId = {
				type,
				id: vi.mocked(createAction).mock.calls[0][0].id,
			};

			// Act

			await dispatch(editor, UNDO_COMMAND);
			const highlightedAfterUndo = hasHighlight(editor);
			await dispatch(editor, REDO_COMMAND);

			// Assert

			expect(highlightedAfterUndo).toBe(false);
			expect(hasHighlight(editor)).toBe(true);
			expect(trashElementAction).toHaveBeenCalledExactlyOnceWith(
				elementId,
			);
			expect(restoreElementAction).toHaveBeenCalledExactlyOnceWith(
				elementId,
			);
		},
	);

	it("Should wait for the extract to be made when its highlight is undone meanwhile", async () => {
		// Arrange

		let finishCreating!: (created: boolean) => void;
		vi.mocked(createExtractAction).mockReturnValue(
			() => new Promise(resolve => (finishCreating = resolve)),
		);
		const editor = await renderEditor();
		await highlight(editor, "yellow");

		// Act

		await dispatch(editor, UNDO_COMMAND);
		const trashedEarly = vi.mocked(trashElementAction).mock.calls.length;
		await act(async () => finishCreating(true));

		// Assert

		expect(trashedEarly).toBe(0);
		expect(trashElementAction).toHaveBeenCalledTimes(1);
	});

	it("Should leave the extract alone when another edit removing its highlight is redone", async () => {
		// Arrange

		const editor = await renderEditor();
		await highlight(editor, "yellow");
		await act(async () =>
			editor.update(() => void $getRoot().clear(), { tag: PASTE_TAG }),
		);

		// Act

		await dispatch(editor, UNDO_COMMAND);
		await dispatch(editor, REDO_COMMAND);

		// Assert

		expect(hasHighlight(editor)).toBe(false);
		expect(trashElementAction).not.toHaveBeenCalled();
		expect(restoreElementAction).not.toHaveBeenCalled();
	});

	it("Should restore the extract and trash it again when removing its highlight is undone and redone", async () => {
		// Arrange

		let viewer!: ViewerButtons;
		const {
			store,
			editors: [editor],
		} = await renderEditors(latest => (viewer = latest));
		await highlight(editor, "yellow");
		addToTree(store, createdExtractId());
		const removeButton = viewer.buttons.find(
			({ name }) => name === "remove-highlight",
		) as FloatingMenuButton;
		await act(async () => removeButton.onClick(editor, false, vi.fn()));
		await act(async () => viewer.confirmHighlightRemoval());
		const highlightedAfterRemoval = hasHighlight(editor);

		// Act

		await dispatch(editor, UNDO_COMMAND);
		const highlightedAfterUndo = hasHighlight(editor);
		await dispatch(editor, REDO_COMMAND);

		// Assert

		expect(highlightedAfterRemoval).toBe(false);
		expect(highlightedAfterUndo).toBe(true);
		expect(restoreElementAction).toHaveBeenCalledTimes(1);
		expect(trashElementAction).toHaveBeenCalledTimes(2);
	});

	it("Should bring back the highlight of a card under the extract when removing the extract's is undone", async () => {
		// Arrange

		let viewer!: ViewerButtons;
		const {
			store,
			editors: [editor],
		} = await renderEditors(
			latest => (viewer = latest),
			markdownToLexicalJson("First passage\n\nSecond passage"),
		);
		for (const [block, id, color] of [
			[1, "card", "blue"],
			// Last, so its passage is what stays selected.
			[0, "extract", "yellow"],
		] as const)
			await act(async () =>
				editor.update(() => {
					$getRoot().select(block, block + 1);
					editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, {
						id,
						color,
					});
				}),
			);
		addToTree(store, "extract", "card");
		const removeButton = viewer.buttons.find(
			({ name }) => name === "remove-highlight",
		) as FloatingMenuButton;
		await act(async () => removeButton.onClick(editor, false, vi.fn()));
		await act(async () => viewer.confirmHighlightRemoval());
		const highlightedAfterRemoval = hasHighlight(editor);

		// Act

		await dispatch(editor, UNDO_COMMAND);

		// Assert

		const restored = JSON.stringify(editor.getEditorState());
		expect(highlightedAfterRemoval).toBe(false);
		expect(restored).toContain('"extract"');
		expect(restored).toContain('"card"');
		expect(restoreElementAction).toHaveBeenCalledExactlyOnceWith({
			type: "extract",
			id: "extract",
		});
	});

	it.each([0, 1])(
		"Should restore the extract once and highlight it in both editors when its removal is undone in editor %i",
		async index => {
			// Arrange

			const editors = await renderRemovedFromBoth();
			const removed = editors.map(hasHighlight);

			// Act

			await dispatch(editors[index], UNDO_COMMAND);

			// Assert

			expect(removed).toEqual([false, false]);
			expect(editors.map(hasHighlight)).toEqual([true, true]);
			expect(restoreElementAction).toHaveBeenCalledExactlyOnceWith({
				type: "extract",
				id: "shared",
			});
			expect(
				loadPendingSourceEdits("asset").filter(
					({ kind }) => kind === "unhighlight",
				),
			).toEqual([]);
		},
	);

	it("Should trash the extract and remove its highlight from both editors when its removal is redone", async () => {
		// Arrange

		const editors = await renderRemovedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);

		// Act

		await dispatch(editors[0], REDO_COMMAND);

		// Assert

		expect(editors.map(hasHighlight)).toEqual([false, false]);
		expect(trashElementAction).toHaveBeenCalledTimes(1);
	});

	it("Should keep the removal pending until it's saved when a highlight is removed", async () => {
		// Arrange & Act

		await renderRemovedFromBoth();

		// Assert

		expect(loadPendingSourceEdits("asset")).toMatchObject([
			{ kind: "unhighlight", seq: 0, highlightIds: ["shared"] },
			{ kind: "unhighlight", seq: 1, highlightIds: ["shared"] },
		]);
	});

	it("Should tell the reader and leave the other editor alone when the extract can't be restored", async () => {
		// Arrange

		const show = vi.spyOn(notifications, "show").mockReturnValue("");
		vi.mocked(restoreElementAction).mockReturnValue(() =>
			Promise.resolve(false),
		);
		const editors = await renderRemovedFromBoth();

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		expect(show).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				message:
					"Couldn't restore the extract made from this highlight.",
			}),
		);
		expect(hasHighlight(editors[1])).toBe(false);
	});

	it("Should trash the extract only after restoring it when the removal is redone in the other editor meanwhile", async () => {
		// Arrange

		let finishRestoring!: (restored: boolean) => void;
		vi.mocked(restoreElementAction).mockReturnValue(
			() => new Promise(resolve => (finishRestoring = resolve)),
		);
		const editors = await renderRemovedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);
		await dispatch(editors[1], UNDO_COMMAND);

		// Act

		await dispatch(editors[1], REDO_COMMAND);
		const trashedEarly = vi.mocked(trashElementAction).mock.calls.length;
		await act(async () => finishRestoring(true));

		// Assert

		expect(trashedEarly).toBe(0);
		expect(trashElementAction).toHaveBeenCalledTimes(1);
		expect(editors.map(hasHighlight)).toEqual([false, false]);
	});

	it("Should restore the extract when undoing its removal failed in one editor and is tried in the other", async () => {
		// Arrange

		vi.spyOn(notifications, "show").mockReturnValue("");
		vi.mocked(restoreElementAction).mockReturnValueOnce(() =>
			Promise.resolve(false),
		);
		const editors = await renderRemovedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);

		// Act

		await dispatch(editors[1], UNDO_COMMAND);

		// Assert

		expect(restoreElementAction).toHaveBeenCalledTimes(2);
		expect(editors.map(hasHighlight)).toEqual([true, true]);
	});

	it("Should highlight only the restored extract in the other editor when another can't be restored", async () => {
		// Arrange

		vi.spyOn(notifications, "show").mockReturnValue("");
		vi.mocked(restoreElementAction).mockImplementation(
			({ id }) =>
				() =>
					Promise.resolve(id === "first"),
		);
		const editors = await renderRemovedFromBoth(
			["first", "second"],
			markdownToLexicalJson("First passage\n\nSecond passage"),
		);

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		const other = JSON.stringify(editors[1].getEditorState());
		expect(other).toContain('"first"');
		expect(other).not.toContain('"second"');
	});

	it("Should remove the highlight on the next visit when the element was left before its extract was trashed", async () => {
		// Arrange

		let finishTrashing!: (trashed: boolean) => void;
		vi.mocked(trashElementAction).mockReturnValue(
			() => new Promise(resolve => (finishTrashing = resolve)),
		);
		let viewer!: ViewerButtons;
		const { store, editors, unmount } = await renderEditors(
			latest => (viewer = latest),
		);
		await highlight(editors[0], "yellow");
		addToTree(store, createdExtractId());
		const content = JSON.stringify(editors[0].getEditorState());
		const removeButton = viewer.buttons.find(
			({ name }) => name === "remove-highlight",
		) as FloatingMenuButton;
		await act(async () => removeButton.onClick(editors[0], false, vi.fn()));
		await act(async () => viewer.confirmHighlightRemoval());
		unmount();
		await act(async () => finishTrashing(true));

		// Act

		const reopened = await renderEditors(undefined, content);

		// Assert

		expect(content).toContain('"highlight"');
		expect(reopened.editors.map(hasHighlight)).toEqual([false, false]);
	});
});
