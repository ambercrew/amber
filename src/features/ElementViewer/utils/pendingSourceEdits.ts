import {
	CollectedPiece,
	CollectedPieceSource,
} from "../../../types/elements/collectedPiece";

export type TextPieceSource = Extract<CollectedPieceSource, { kind: "text" }>;

/** A change to one editor's highlights (`seq`, as in `CollectedPieceSource`), which waits for it to be live, then for it to be saved. */
export type SourceEdit = { id: string } & (
	| {
			kind: "highlight";
			seq: number;
			extractId: string;
			/** The split's passages the extract was made from. */
			sources: TextPieceSource[];
	  }
	| { kind: "unhighlight"; seq: number; highlightIds: string[] }
);

const storageKey = (elementId: string) => `pending-source-edits.${elementId}`;

/** The edits an element's editors still wait for, kept so leaving it or closing the app loses none. */
export function loadPendingSourceEdits(elementId: string): SourceEdit[] {
	try {
		const saved = JSON.parse(
			localStorage.getItem(storageKey(elementId)) ?? "[]",
		) as unknown;
		return Array.isArray(saved) ? (saved as SourceEdit[]) : [];
	} catch {
		return [];
	}
}

export function savePendingSourceEdits(elementId: string, edits: SourceEdit[]) {
	const key = storageKey(elementId);
	try {
		if (edits.length === 0) localStorage.removeItem(key);
		else localStorage.setItem(key, JSON.stringify(edits));
	} catch {
		// Full storage only costs the source its highlights, not the extract.
	}
}

export function addPendingSourceEdits(elementId: string, edits: SourceEdit[]) {
	savePendingSourceEdits(elementId, [
		...loadPendingSourceEdits(elementId),
		...edits,
	]);
}

/** Whether a split saved as `content` has `edit` in it, so nothing is left to do. */
export function isSourceEditSaved(edit: SourceEdit, content: string) {
	return edit.kind === "highlight"
		? content.includes(edit.extractId)
		: !edit.highlightIds.some(id => content.includes(id));
}

/** Drops the pending edits `isDone` picks. */
export function dropPendingSourceEdits(
	elementId: string,
	isDone: (edit: SourceEdit) => boolean,
) {
	savePendingSourceEdits(
		elementId,
		loadPendingSourceEdits(elementId).filter(edit => !isDone(edit)),
	);
}

/** Keeps the pending removals `isAffected` picks from removing these highlights, dropping any with none left. */
export function keepHighlights(
	elementId: string,
	highlightIds: string[],
	isAffected: (edit: SourceEdit) => boolean,
) {
	savePendingSourceEdits(
		elementId,
		loadPendingSourceEdits(elementId).flatMap(edit => {
			if (edit.kind === "highlight" || !isAffected(edit)) return [edit];
			const left = edit.highlightIds.filter(
				id => !highlightIds.includes(id),
			);
			return left.length > 0 ? [{ ...edit, highlightIds: left }] : [];
		}),
	);
}

/** The edits highlighting `pieces` as the extract made from them, in reading order. */
export function highlightEditsFor(
	extractId: string,
	pieces: CollectedPiece[],
): SourceEdit[] {
	const bySeq = new Map<number, TextPieceSource[]>();
	for (const { source } of pieces) {
		if (source.kind !== "text") continue;
		bySeq.set(source.seq, [...(bySeq.get(source.seq) ?? []), source]);
	}
	return [...bySeq]
		.sort(([a], [b]) => a - b)
		.map(([seq, sources]) => ({
			id: crypto.randomUUID(),
			kind: "highlight",
			seq,
			extractId,
			sources: sources.sort((a, b) => a.start - b.start),
		}));
}
