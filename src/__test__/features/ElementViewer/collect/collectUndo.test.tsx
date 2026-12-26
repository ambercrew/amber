import { act, screen, waitFor } from "@testing-library/react";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	$getSelection,
	getNearestEditorFromDOMNode,
	HISTORY_PUSH_TAG,
	LexicalEditor,
	REDO_COMMAND,
	SKIP_DOM_SELECTION_TAG,
	SKIP_SCROLL_INTO_VIEW_TAG,
	UNDO_COMMAND,
} from "lexical";
import { Notifications, notifications } from "@mantine/notifications";
import userEvent from "@testing-library/user-event";
import { runReadingCommand } from "../../../../commands/readingCommands";
import { markdownToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { COLLECT_SELECTION_COMMAND } from "../../../../features/ElementViewer/collect/collectCommands";
import CollectPlugin from "../../../../features/ElementViewer/collect/CollectPlugin";
import { useElementCollect } from "../../../../features/ElementViewer/collect/useElementCollect";
import ElementEditor from "../../../../features/ElementViewer/components/ElementEditor";
import { useCollectedPieces } from "../../../../features/ElementViewer/hooks/useCollectedPieces";
import { createExtractAction } from "../../../../stores/elements/elementsActions";
import {
	restoreElementAction,
	trashElementAction,
} from "../../../../stores/trash/trashActions";
import {
	extractCreationStarted,
	piecesDiscarded,
} from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPieces } from "../../../../stores/collectedPieces/collectedPiecesSelectors";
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

const ELEMENT_ID: ElementId = { type: "extract", id: "extract-1" };
const CONTENT = markdownToLexicalJson("First passage\n\nSecond passage");
const SEQS = [0, 1];

function Viewer({ onSave }: { onSave: (content: string) => Promise<void> }) {
	const collect = useElementCollect(ELEMENT_ID.id, SEQS);
	useCollectedPieces(ELEMENT_ID);
	return SEQS.map(seq => (
		<ElementEditor
			key={seq}
			initialContent={CONTENT}
			buttons={[]}
			onChange={onSave}>
			<CollectPlugin seq={seq} host={collect} />
		</ElementEditor>
	));
}

async function renderEditor() {
	const onSave = vi.fn(() => Promise.resolve());
	const { store, unmount } = renderWithProviders(
		<>
			<Notifications />
			<Viewer onSave={onSave} />
		</>,
	);
	await act(async () => {});
	const editors = screen
		.getAllByLabelText("Rich text editor")
		.map(element => getNearestEditorFromDOMNode(element)!);
	const [editor] = editors;
	const previews = () =>
		selectCollectedPieces(store.getState()).map(({ preview }) => preview);
	return { store, editor, editors, previews, onSave, unmount };
}

/** Missing in jsdom, and read to place the menu at the selection. */
function stubRangeRects() {
	Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => new DOMRect();
}

async function collect(editor: LexicalEditor, block: number) {
	await act(async () =>
		editor.update(() => {
			$getRoot().select(block, block + 1);
		}),
	);
	await act(
		async () =>
			void editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined),
	);
}

async function dispatch(editor: LexicalEditor, command: typeof UNDO_COMMAND) {
	await act(async () => void editor.dispatchCommand(command, undefined));
}

async function typeLater(editor: LexicalEditor) {
	await act(async () =>
		editor.update(
			() =>
				void $getRoot().append(
					$createParagraphNode().append($createTextNode("Later")),
				),
			{ tag: HISTORY_PUSH_TAG },
		),
	);
}

function hasHighlight(editor: LexicalEditor) {
	return JSON.stringify(editor.getEditorState()).includes('"highlight"');
}

/** One extract made from a piece of each editor, whose pieces are then gone from the list. */
async function renderCreatedFromBoth() {
	const rendered = await renderEditor();
	const { store, editors } = rendered;
	await collect(editors[0], 0);
	await collect(editors[1], 1);
	await act(async () => {
		store.dispatch(runReadingCommand({ type: "create-collected-extract" }));
	});
	const extract: ElementId = {
		type: "extract",
		id: vi.mocked(createExtractAction).mock.lastCall![0].id,
	};
	return { ...rendered, extract };
}

describe("undoing an extract made from collected pieces", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		stubRangeRects();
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
	afterEach(() => act(() => void notifications.clean()));

	it.each([0, 1])(
		"Should trash the extract, remove both highlights and bring the pieces back when undone in editor %i",
		async index => {
			// Arrange

			const { editors, previews, extract } =
				await renderCreatedFromBoth();
			const created = editors.map(hasHighlight);
			const piecesAfterCreating = previews();

			// Act

			await dispatch(editors[index], UNDO_COMMAND);

			// Assert

			expect(created).toEqual([true, true]);
			expect(piecesAfterCreating).toEqual([]);
			expect(trashElementAction).toHaveBeenCalledExactlyOnceWith(extract);
			expect(editors.map(hasHighlight)).toEqual([false, false]);
			expect(previews()).toEqual(["First passage", "Second passage"]);
			await waitFor(() =>
				expect(
					screen.queryByText("Extract created from 2 pieces"),
				).toBeNull(),
			);
		},
	);

	it("Should restore the extract and both highlights and take the pieces when redone", async () => {
		// Arrange

		const { editors, previews, extract } = await renderCreatedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);

		// Act

		await dispatch(editors[0], REDO_COMMAND);

		// Assert

		expect(restoreElementAction).toHaveBeenCalledExactlyOnceWith(extract);
		expect(editors.map(hasHighlight)).toEqual([true, true]);
		expect(previews()).toEqual([]);
	});

	it("Should take back the piece itself when undone once more", async () => {
		// Arrange

		const { editors, previews } = await renderCreatedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		expect(previews()).toEqual(["Second passage"]);
	});

	it("Should keep the other highlight and the pieces used when the extract can't be trashed", async () => {
		// Arrange

		const { editors, previews } = await renderCreatedFromBoth();
		vi.mocked(trashElementAction).mockReturnValue(() =>
			Promise.resolve(false),
		);

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		expect(hasHighlight(editors[1])).toBe(true);
		expect(previews()).toEqual([]);
	});

	it("Should take back the other editor's own piece when undone there after undoing the extract", async () => {
		// Arrange

		const { editors, previews } = await renderCreatedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);

		// Act

		await dispatch(editors[1], UNDO_COMMAND);

		// Assert

		expect(restoreElementAction).not.toHaveBeenCalled();
		expect(editors.map(hasHighlight)).toEqual([false, false]);
		expect(previews()).toEqual(["First passage"]);
	});

	it("Should restore the extract in both editors when redone in the other one", async () => {
		// Arrange

		const { editors, previews } = await renderCreatedFromBoth();
		await dispatch(editors[0], UNDO_COMMAND);

		// Act

		await dispatch(editors[1], REDO_COMMAND);

		// Assert

		expect(restoreElementAction).toHaveBeenCalledTimes(1);
		expect(editors.map(hasHighlight)).toEqual([true, true]);
		expect(previews()).toEqual([]);
	});

	it("Should keep the other editor's later text when the extract is undone", async () => {
		// Arrange

		const { editors } = await renderCreatedFromBoth();
		await typeLater(editors[1]);

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		expect(editors.map(hasHighlight)).toEqual([false, false]);
		expect(JSON.stringify(editors[1].getEditorState())).toContain("Later");
	});

	it("Should take the pieces again and return them when the notification's Undo is undone and redone", async () => {
		// Arrange

		const user = userEvent.setup();
		const { editors, previews } = await renderCreatedFromBoth();
		await user.click(await screen.findByRole("button", { name: "Undo" }));
		const afterUndo = previews();

		// Act

		await dispatch(editors[0], UNDO_COMMAND);
		const afterCtrlZ = previews();
		await dispatch(editors[0], REDO_COMMAND);

		// Assert

		expect(afterUndo).toEqual(["First passage", "Second passage"]);
		expect(afterCtrlZ).toEqual([]);
		expect(previews()).toEqual(["First passage", "Second passage"]);
	});

	it("Should leave the caret and scroll position alone in the other editor when undone in the focused one", async () => {
		// Arrange

		const { editors } = await renderCreatedFromBoth();
		act(() => editors[0].getRootElement()!.focus());
		let edits = 0;
		editors[1].registerUpdateListener(({ dirtyElements }) => {
			if (dirtyElements.size > 0) edits++;
		});

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		// jsdom doesn't move the focus with the selection, so only there being none to restore tells.
		expect(edits).toBeGreaterThan(0);
		expect(editors[1].read($getSelection)).toBeNull();
	});

	it("Should leave the caret and scroll position alone in the other editor when a new step is added there", async () => {
		// Arrange

		const { editors } = await renderCreatedFromBoth();
		await typeLater(editors[1]);
		act(() => editors[0].getRootElement()!.focus());
		const tagsOfEdits: string[][] = [];
		editors[1].registerUpdateListener(({ tags, dirtyElements }) => {
			if (dirtyElements.size > 0) tagsOfEdits.push([...tags]);
		});

		// Act

		await dispatch(editors[0], UNDO_COMMAND);

		// Assert

		expect(tagsOfEdits).toEqual([
			expect.arrayContaining([
				SKIP_DOM_SELECTION_TAG,
				SKIP_SCROLL_INTO_VIEW_TAG,
			]),
		]);
	});
});

describe("undoing a collected piece", () => {
	beforeEach(() => {
		localStorage.clear();
		stubRangeRects();
	});

	it("Should take back one piece at a time and collect it again when undone and redone", async () => {
		// Arrange

		const { editor, previews } = await renderEditor();
		await collect(editor, 0);
		await collect(editor, 1);

		// Act

		await dispatch(editor, UNDO_COMMAND);
		const afterUndo = previews();
		await dispatch(editor, UNDO_COMMAND);
		const afterSecondUndo = previews();
		await dispatch(editor, REDO_COMMAND);
		await dispatch(editor, REDO_COMMAND);

		// Assert

		expect(afterUndo).toEqual(["First passage"]);
		expect(afterSecondUndo).toEqual([]);
		expect(previews()).toEqual(["First passage", "Second passage"]);
	});

	it("Should undo the piece at once when the same passage was collected twice", async () => {
		// Arrange

		const { editor, previews } = await renderEditor();
		await collect(editor, 0);
		await collect(editor, 0);

		// Act

		await dispatch(editor, UNDO_COMMAND);

		// Assert

		expect(previews()).toEqual([]);
	});

	it("Should not collect a piece again on redo when it was discarded before the undo", async () => {
		// Arrange

		const { store, editor, previews } = await renderEditor();
		await collect(editor, 0);
		act(() => void store.dispatch(piecesDiscarded()));

		// Act

		await dispatch(editor, UNDO_COMMAND);
		await dispatch(editor, REDO_COMMAND);

		// Assert

		expect(previews()).toEqual([]);
	});

	it("Should keep the piece when it's undone while its extract is being made", async () => {
		// Arrange

		const { store, editor, previews } = await renderEditor();
		await collect(editor, 0);
		act(() => void store.dispatch(extractCreationStarted(ELEMENT_ID)));

		// Act

		await dispatch(editor, UNDO_COMMAND);

		// Assert

		expect(previews()).toEqual(["First passage"]);
	});

	it("Should leave the content unsaved when only pieces were collected and undone", async () => {
		// Arrange

		const { editor, onSave, unmount } = await renderEditor();
		await collect(editor, 0);
		await dispatch(editor, UNDO_COMMAND);

		// Act

		// Leaving saves whatever is pending.
		await act(async () => unmount());

		// Assert

		expect(onSave).not.toHaveBeenCalled();
	});
});
