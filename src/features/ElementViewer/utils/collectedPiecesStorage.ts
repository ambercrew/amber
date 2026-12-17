import { ElementId } from "../../../types/elements/elementId";
import { CollectedPiece } from "../../../types/elements/collectedPiece";

const KEY_PREFIX = "collected-pieces.";

function storageKey({ type, id }: ElementId) {
	return `${KEY_PREFIX}${type}.${id}`;
}

/** An element's pieces saved by an earlier run; none when unreadable. */
export function loadCollectedPieces(elementId: ElementId): CollectedPiece[] {
	try {
		const saved = JSON.parse(
			localStorage.getItem(storageKey(elementId)) ?? "[]",
		) as unknown;
		return Array.isArray(saved) ? (saved as CollectedPiece[]) : [];
	} catch {
		return [];
	}
}

/** Saves an element's pieces but its captured images, which local storage's few megabytes can't hold. */
export function saveCollectedPieces(
	elementId: ElementId,
	pieces: CollectedPiece[],
) {
	const key = storageKey(elementId);
	const kept = pieces.filter(piece => !piece.imageSrc);
	try {
		if (kept.length === 0) localStorage.removeItem(key);
		else localStorage.setItem(key, JSON.stringify(kept));
	} catch {
		// Full storage only loses them on restart; they stay in memory meanwhile.
	}
}
