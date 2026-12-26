import { runReadingCommand } from "../../../commands/readingCommands";
import { viewedBlocksReported } from "../../../stores/aiContext/aiContextReducer";
import { selectAiViewedBlocks } from "../../../stores/aiContext/aiContextSelectors";
import { AppDispatch, RootState } from "../../../stores/store";
import { ElementId } from "../../../types/elements/elementId";
import { ViewedBlocks } from "../../../types/elements/viewedBlocks";

/** What the reader sees of `elementId` right now; `undefined` unless its text view is open. */
export function measureViewedBlocks(elementId: ElementId | null) {
	return (
		dispatch: AppDispatch,
		getState: () => RootState,
	): ViewedBlocks | undefined => {
		dispatch(viewedBlocksReported(null));
		// The open view answers while this is dispatched.
		dispatch(runReadingCommand({ type: "report-viewed-blocks" }));
		const viewed = selectAiViewedBlocks(getState());
		if (!viewed || viewed.learningAssetId !== elementId?.id)
			return undefined;
		return { first: viewed.first, last: viewed.last };
	};
}
