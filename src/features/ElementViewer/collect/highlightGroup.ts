import { HistoryEffect } from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import { AppDispatch } from "../../../stores/store";
import { ElementId } from "../../../types/elements/elementId";
import {
	restoreMadeElements,
	trashMadeElements,
} from "../utils/elementHistoryEffects";
import {
	addPendingSourceEdits,
	dropPendingSourceEdits,
	keepHighlights,
	SourceEdit,
} from "../utils/pendingSourceEdits";
import { EditHistory } from "./collectHost";

export interface HighlightGroupOptions {
	highlightIds: string[];
	/** The elements made from them, trashed and restored along with them; each has its highlight's id. */
	elements: ElementId[];
	/** The edits making them that are known so far. */
	highlightEdits: SourceEdit[];
	/** Whether it starts with the highlights removed and the elements trashed. */
	removed: boolean;
	/** Carries out the edits an undo or redo queued. */
	applyPending: () => void;
	/** Called once an undo or redo has trashed elements, with the ids of the highlights that go. */
	onRemoved?: (highlightIds: string[]) => void;
	/** Called once an undo or redo has restored elements, with the ids of the highlights that return. */
	onRestored?: (highlightIds: string[]) => void;
}

/** Highlights across an element's editors that are made and removed as one, along with their elements, from whichever editor it's undone in. */
export interface HighlightGroup {
	/** Makes the edit removing them from one editor. */
	removalFor: (seq: number) => SourceEdit;
	owns: (edit: SourceEdit) => boolean;
	/** How one of its edits is undone and redone; nothing when it has no elements. */
	historyOf: (edit: SourceEdit) => EditHistory | undefined;
	/** Tells which edits would reverse a removal just made in an editor. */
	removedFrom: (seq: number, reversal: SourceEdit[]) => void;
	isRemoved: () => boolean;
}

export function createHighlightGroup(
	dispatch: AppDispatch,
	elementId: string,
	{
		highlightIds,
		elements,
		highlightEdits,
		removed,
		applyPending,
		onRemoved,
		onRestored,
	}: HighlightGroupOptions,
): HighlightGroup {
	const editIds = new Set(highlightEdits.map(({ id }) => id));
	/** The edits highlighting each editor again, empty until it's known what was removed there. */
	const editsBySeq = new Map<number, SourceEdit[]>();
	for (const edit of highlightEdits)
		editsBySeq.set(edit.seq, [...(editsBySeq.get(edit.seq) ?? []), edit]);
	/** The highlights removed now: some of them when only some elements could be trashed or restored. */
	const removedIds = new Set(removed ? highlightIds : []);
	const elementIds = new Set(elements.map(({ id }) => id));
	/** Those whose element is gone for good, which follow the others. */
	const withoutElement = highlightIds.filter(id => !elementIds.has(id));

	const newId = () => {
		const id = crypto.randomUUID();
		editIds.add(id);
		return id;
	};
	const owns = ({ id }: SourceEdit) => editIds.has(id);
	const removalFor = (seq: number): SourceEdit => {
		if (!editsBySeq.has(seq)) editsBySeq.set(seq, []);
		return {
			id: newId(),
			kind: "unhighlight",
			seq,
			highlightIds: [...removedIds],
		};
	};
	const queue = (edits: SourceEdit[]) => {
		addPendingSourceEdits(elementId, edits);
		applyPending();
	};

	// Both leave out what another editor's undo or redo already did, and what fails can be tried again from any.
	async function restore() {
		const restored = await restoreMadeElements(
			dispatch,
			elements.filter(({ id }) => removedIds.has(id)),
		);
		if (restored.length === 0) return;
		const ids = [...withoutElement, ...restored.map(({ id }) => id)];
		for (const id of ids) removedIds.delete(id);
		// Else those not saved yet would remove the highlights again on the next visit.
		keepHighlights(elementId, ids, owns);
		onRestored?.(ids);
		queue(
			[...editsBySeq.values()]
				.flat()
				.filter(edit => isHighlightEditOf(edit, ids))
				.map(edit => ({ ...edit, id: newId() })),
		);
	}

	async function remove() {
		const trashed = await trashMadeElements(
			dispatch,
			elements.filter(({ id }) => !removedIds.has(id)),
		);
		if (trashed.length === 0) return;
		const ids = [...withoutElement, ...trashed.map(({ id }) => id)];
		for (const id of ids) removedIds.add(id);
		dropPendingSourceEdits(elementId, edit => isHighlightEditOf(edit, ids));
		onRemoved?.(ids);
		queue([...editsBySeq.keys()].map(removalFor));
	}

	// Each editor runs only its own effects in order, so those of different editors take turns here.
	let running = Promise.resolve();
	const inTurn = (action: () => Promise<void>) => () => {
		const turn = running.then(action);
		running = turn.catch(() => undefined);
		return turn;
	};
	const [removing, restoring] = [inTurn(remove), inTurn(restore)];
	const highlighted: HistoryEffect = { undo: removing, redo: restoring };
	const unhighlighted: HistoryEffect = { undo: restoring, redo: removing };

	return {
		removalFor,
		owns,
		historyOf: ({ kind }) => {
			if (elements.length === 0) return undefined;
			// An editor's step covers every highlight, so it can't stand for only some.
			const whole =
				removedIds.size === 0 ||
				removedIds.size === highlightIds.length;
			const [effect, reversed] =
				kind === "highlight"
					? [highlighted, unhighlighted]
					: [unhighlighted, highlighted];
			return { effect, reversed: whole ? reversed : undefined };
		},
		removedFrom: (seq, reversal) =>
			editsBySeq.set(seq, [
				...(editsBySeq.get(seq) ?? []).filter(
					edit =>
						!reversal.some(
							other =>
								edit.kind === "highlight" &&
								isHighlightEditOf(other, [edit.extractId]),
						),
				),
				...reversal,
			]),
		isRemoved: () => removedIds.size > 0,
	};
}

/** Whether `edit` highlights one of these extracts. */
export function isHighlightEditOf(edit: SourceEdit, highlightIds: string[]) {
	return edit.kind === "highlight" && highlightIds.includes(edit.extractId);
}
