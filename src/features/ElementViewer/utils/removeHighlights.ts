import { runReadingCommand } from "../../../commands/readingCommands";
import { selectCanRemoveHighlightsOf } from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { AppDispatch, RootState } from "../../../stores/store";
import { ElementId } from "../../../types/elements/elementId";
import {
	addPendingHighlightRemoval,
	HighlightRemoval,
} from "./pendingHighlightRemovals";

/** Has `source`'s view remove highlights in all its editors, now or, if it was left meanwhile, on the next visit. */
export const removeHighlights =
	(source: ElementId, removal: HighlightRemoval) =>
	(dispatch: AppDispatch, getState: () => RootState) => {
		if (selectCanRemoveHighlightsOf(getState(), source))
			dispatch(
				runReadingCommand({ type: "remove-highlights", ...removal }),
			);
		else addPendingHighlightRemoval(source.id, removal);
	};
