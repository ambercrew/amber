import {
	ELEMENTS_DELETED_EVENT,
	ElementsDeletedEventDto,
} from "../../../api/trash/events/elementsDeletedEvent";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { saveCollectedPieces } from "../utils/collectedPiecesStorage";
import { savePendingSourceEdits } from "../utils/pendingSourceEdits";

/**
 * Drops what local storage keeps of an element deleted for good. Never by its absence from the tree:
 * each account has its own database, so another's elements are absent too.
 */
export function usePruneCollectedPieces() {
	useTauriEvent<ElementsDeletedEventDto>(
		ELEMENTS_DELETED_EVENT,
		({ elementIds }) => {
			for (const elementId of elementIds) {
				saveCollectedPieces(elementId, []);
				savePendingSourceEdits(elementId.id, []);
			}
		},
	);
}
