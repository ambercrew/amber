import { buildEditorFromExtensions } from "@lexical/extension";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	defineExtension,
	HISTORY_MERGE_TAG,
	type LexicalEditor,
	REDO_COMMAND,
	UNDO_COMMAND,
} from "lexical";
import {
	$addHistoryEffect,
	HistoryEffect,
	HistoryEffectsExtension,
	stepHistoryQuietly,
} from "../../../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";

function buildEditor(): LexicalEditor {
	const editor = buildEditorFromExtensions(
		defineExtension({
			name: "test",
			dependencies: [HistoryEffectsExtension],
			$initialEditorState: () => {
				$getRoot().append($createParagraphNode());
			},
			onError: error => {
				throw error;
			},
		}),
	);
	editor.setRootElement(document.createElement("div"));
	return editor;
}

function edit(editor: LexicalEditor, effect?: HistoryEffect, tag?: string) {
	editor.update(
		() => {
			$getRoot().append(
				$createParagraphNode().append($createTextNode("Added")),
			);
			if (effect) $addHistoryEffect(effect);
		},
		{ discrete: true, tag },
	);
}

const settle = () => new Promise(resolve => setTimeout(resolve));

async function undo(editor: LexicalEditor) {
	editor.dispatchCommand(UNDO_COMMAND, undefined);
	await settle();
}

async function redo(editor: LexicalEditor) {
	editor.dispatchCommand(REDO_COMMAND, undefined);
	await settle();
}

function recordingEffect(log: string[], name: string): HistoryEffect {
	return {
		undo: () => void log.push(`undo ${name}`),
		redo: () => void log.push(`redo ${name}`),
	};
}

describe("HistoryEffectsExtension", () => {
	it("Should undo and redo an effect when its edit is undone and redone", async () => {
		// Arrange

		const log: string[] = [];
		const editor = buildEditor();
		edit(editor, recordingEffect(log, "a"));

		// Act

		await undo(editor);
		await redo(editor);
		await undo(editor);

		// Assert

		expect(log).toEqual(["undo a", "redo a", "undo a"]);
	});

	it("Should undo only the undone edit's effect when other edits surround it", async () => {
		// Arrange

		const log: string[] = [];
		const editor = buildEditor();
		edit(editor, recordingEffect(log, "a"));
		edit(editor);
		edit(editor, recordingEffect(log, "b"));
		edit(editor);

		// Act

		await undo(editor);
		const afterPlainEdit = [...log];
		await undo(editor);
		await undo(editor);

		// Assert

		expect(afterPlainEdit).toEqual([]);
		expect(log).toEqual(["undo b"]);
	});

	it("Should forget an undone effect when a new edit replaces it", async () => {
		// Arrange

		const log: string[] = [];
		const editor = buildEditor();
		edit(editor, recordingEffect(log, "a"));
		await undo(editor);
		edit(editor);

		// Act

		await undo(editor);
		await redo(editor);

		// Assert

		expect(log).toEqual(["undo a"]);
	});

	it("Should keep the effect with its edit when later updates merge into it", async () => {
		// Arrange

		const log: string[] = [];
		const editor = buildEditor();
		edit(editor, recordingEffect(log, "a"));
		edit(editor, undefined, HISTORY_MERGE_TAG);

		// Act

		await undo(editor);
		edit(editor, undefined, HISTORY_MERGE_TAG);
		await redo(editor);

		// Assert

		expect(log).toEqual(["undo a", "redo a"]);
	});

	it("Should finish undoing before redoing when both are asked for at once", async () => {
		// Arrange

		const log: string[] = [];
		const editor = buildEditor();
		edit(editor, {
			undo: async () => {
				await settle();
				log.push("undone");
			},
			redo: () => void log.push("redone"),
		});

		// Act

		editor.dispatchCommand(UNDO_COMMAND, undefined);
		editor.dispatchCommand(REDO_COMMAND, undefined);
		await settle();
		await settle();

		// Assert

		expect(log).toEqual(["undone", "redone"]);
	});

	it("Should run later effects when one fails", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		const log: string[] = [];
		const editor = buildEditor();
		edit(editor, recordingEffect(log, "a"));
		edit(editor, {
			undo: () => Promise.reject(new Error("Busy")),
			redo: () => {},
		});

		// Act

		await undo(editor);
		await undo(editor);

		// Assert

		expect(log).toEqual(["undo a"]);
	});

	it("Should undo and redo an edit without its effect when stepped quietly", async () => {
		// Arrange

		const log: string[] = [];
		const editor = buildEditor();
		const effect = recordingEffect(log, "a");
		edit(editor, effect);
		const text = () => editor.read(() => $getRoot().getTextContent());

		// Act

		const undone = stepHistoryQuietly(editor, effect, "undo");
		const textAfterUndo = text();
		const redone = stepHistoryQuietly(editor, effect, "redo");
		const textAfterRedo = text();
		await settle();
		const logAfterSteps = [...log];
		await undo(editor);

		// Assert

		expect([undone, redone]).toEqual([true, true]);
		expect(textAfterUndo).not.toContain("Added");
		expect(textAfterRedo).toContain("Added");
		expect(logAfterSteps).toEqual([]);
		expect(log).toEqual(["undo a"]);
	});

	it("Should leave the text alone when stepped quietly after a later edit", () => {
		// Arrange

		const editor = buildEditor();
		const effect = recordingEffect([], "a");
		edit(editor, effect);
		edit(editor);
		const before = editor.getEditorState();

		// Act

		const undone = stepHistoryQuietly(editor, effect, "undo");

		// Assert

		expect(undone).toBe(false);
		expect(editor.getEditorState()).toBe(before);
	});
});
