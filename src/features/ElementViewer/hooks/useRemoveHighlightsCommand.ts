import { useEffect, useEffectEvent } from "react";
import { useReadingCommand } from "../../../commands/readingCommands";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { highlightRemovalReadyChanged } from "../../../stores/collectedPieces/collectedPiecesReducer";
import {
	HighlightRemoval,
	takePendingHighlightRemovals,
} from "../utils/pendingHighlightRemovals";

/** Handles `remove-highlights` in an element's open view once it's `ready` to, along with those kept since it was left. */
export function useRemoveHighlightsCommand(
	elementId: string,
	handler: (removal: HighlightRemoval) => void,
	ready = true,
) {
	const dispatch = useAppDispatch();
	const handle = useEffectEvent(handler);
	useReadingCommand("remove-highlights", handler);

	useEffect(() => {
		if (!ready) return;
		dispatch(highlightRemovalReadyChanged(true));
		for (const removal of takePendingHighlightRemovals(elementId))
			handle(removal);
		return () => {
			dispatch(highlightRemovalReadyChanged(false));
		};
	}, [dispatch, elementId, ready]);
}
