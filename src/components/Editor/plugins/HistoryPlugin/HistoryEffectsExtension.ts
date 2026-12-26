import { getPeerDependencyFromEditor } from "@lexical/extension";
import { HistoryExtension, HistoryStateEntry } from "@lexical/history";
import {
	$addUpdateTag,
	$getEditor,
	$getRoot,
	defineExtension,
	HISTORIC_TAG,
	HISTORY_PUSH_TAG,
	LexicalEditor,
	REDO_COMMAND,
	UNDO_COMMAND,
} from "lexical";

/** What an edit did outside the editor's text, to be reversed and repeated along with it. */
export interface HistoryEffect {
	undo: () => Promise<void> | void;
	redo: () => Promise<void> | void;
}

interface HistoryEffectEntry {
	/** How long the undo stack is with the effect's edit on top of it; so the history must stay uncapped (no `maxDepth`). */
	depth: number;
	effect: HistoryEffect;
}

const EXTENSION_NAME = "@amber/history-effects";

/** Runs the effects added with `$addHistoryEffect` as their edits are undone and redone, one at a time. */
export const HistoryEffectsExtension = defineExtension({
	name: EXTENSION_NAME,
	dependencies: [HistoryExtension],
	build: () => ({
		/** The current update's effects, until it's committed. */
		added: [] as HistoryEffect[],
		done: [] as HistoryEffectEntry[],
		undone: [] as HistoryEffectEntry[],
		/** Whether the step being undone or redone leaves its effect alone. */
		quiet: false,
	}),
	register: (editor, _config, state) => {
		const { historyState } = state.getDependency(HistoryExtension).output;
		const output = state.getOutput();
		const { added, done, undone } = output;
		let queue = Promise.resolve();
		const run = (action: () => Promise<void> | void) => {
			if (output.quiet) return;
			queue = queue.then(action).catch((error: unknown) => {
				// eslint-disable-next-line no-console
				console.error(error);
			});
		};

		// Registered after the history's own listener, so its stacks already include the update.
		return editor.registerUpdateListener(({ tags }) => {
			const { undoStack, redoStack } = historyState.peek();
			const depth = undoStack.length;
			const effects = added.splice(0);

			if (tags.has(HISTORIC_TAG)) {
				while (done.length > 0 && done[done.length - 1].depth > depth) {
					const entry = done.pop()!;
					undone.push(entry);
					run(entry.effect.undo);
				}
				while (
					undone.length > 0 &&
					undone[undone.length - 1].depth <= depth
				) {
					const entry = undone.pop()!;
					done.push(entry);
					run(entry.effect.redo);
				}
				return;
			}

			// A new edit after an undo leaves nothing to redo.
			if (redoStack.length === 0) undone.length = 0;
			done.push(...effects.map(effect => ({ depth, effect })));
		});
	},
});

/** Ties `effect` to the running update, which becomes an undo step of its own, even when it leaves the text as it is. */
export function $addHistoryEffect(effect: HistoryEffect) {
	const effects = getPeerDependencyFromEditor<typeof HistoryEffectsExtension>(
		$getEditor(),
		EXTENSION_NAME,
	);
	if (!effects) return;
	$addUpdateTag(HISTORY_PUSH_TAG);
	// The history skips an update that changed no node.
	$getRoot().markDirty();
	effects.output.added.push(effect);
}

/**
 * Undoes `effect`'s edit if it's the next to be undone, or redoes it if it's the next to be redone, without running
 * the effect, for when that already happened elsewhere. Returns whether it did.
 */
export function stepHistoryQuietly(
	editor: LexicalEditor,
	effect: HistoryEffect,
	direction: "undo" | "redo",
): boolean {
	const output = getPeerDependencyFromEditor<typeof HistoryEffectsExtension>(
		editor,
		EXTENSION_NAME,
	)?.output;
	const history = getPeerDependencyFromEditor<typeof HistoryExtension>(
		editor,
		HistoryExtension.name,
	)?.output.historyState.peek();
	if (!output || !history) return false;

	const undoing = direction === "undo";
	const entries = undoing ? output.done : output.undone;
	const entry = entries[entries.length - 1] as HistoryEffectEntry | undefined;
	const stack = undoing ? history.undoStack : history.redoStack;
	const depth = history.undoStack.length + (undoing ? 0 : 1);
	if (entry?.effect !== effect || entry.depth !== depth) return false;
	if (stack.length === 0) return false;

	if (!editor.getRootElement()?.contains(document.activeElement))
		stack.push(withoutSelection(stack.pop()!));
	output.quiet = true;
	try {
		editor.dispatchCommand(
			undoing ? UNDO_COMMAND : REDO_COMMAND,
			undefined,
		);
	} finally {
		output.quiet = false;
	}
	return true;
}

/** Restoring a caret would take the focus from where the reader is, and scroll there. */
function withoutSelection(entry: HistoryStateEntry): HistoryStateEntry {
	return { ...entry, editorState: entry.editorState.clone(null) };
}
