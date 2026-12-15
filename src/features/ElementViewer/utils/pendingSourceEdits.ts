import {
	CollectedPiece,
	CollectedPieceSource,
} from "../../../types/elements/collectedPiece";

export type TextPieceSource = Extract<CollectedPieceSource, { kind: "text" }>;

/** A change to one split's highlights, which waits for the split to be live, then for it to be saved. */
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

const storageKey = (learningAssetId: string) =>
	`pending-source-edits.${learningAssetId}`;

/** The edits a text learning asset's splits still wait for, kept so leaving it or closing the app loses none. */
export function loadPendingSourceEdits(learningAssetId: string): SourceEdit[] {
	try {
		const saved = JSON.parse(
			localStorage.getItem(storageKey(learningAssetId)) ?? "[]",
		) as unknown;
		return Array.isArray(saved) ? (saved as SourceEdit[]) : [];
	} catch {
		return [];
	}
}

export function savePendingSourceEdits(
	learningAssetId: string,
	edits: SourceEdit[],
) {
	const key = storageKey(learningAssetId);
	try {
		if (edits.length === 0) localStorage.removeItem(key);
		else localStorage.setItem(key, JSON.stringify(edits));
	} catch {
		// Full storage only costs the source its highlights, not the extract.
	}
}

/** Whether a split saved as `content` has `edit` in it, so nothing is left to do. */
export function isSourceEditSaved(edit: SourceEdit, content: string) {
	return edit.kind === "highlight"
		? content.includes(edit.extractId)
		: !edit.highlightIds.some(id => content.includes(id));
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
