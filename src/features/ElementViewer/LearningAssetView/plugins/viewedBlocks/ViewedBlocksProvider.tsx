import { PropsWithChildren } from "react";
import { useReadingCommand } from "../../../../../commands/readingCommands";
import useAppDispatch from "../../../../../hooks/useAppDispatch";
import { viewedBlocksReported } from "../../../../../stores/aiContext/aiContextReducer";
import { useReaderCore } from "../../core/readerCoreContext";

/** Answers `report-viewed-blocks`, measuring only then, as it costs layout reads. */
function ViewedBlocksProvider({ children }: PropsWithChildren) {
	const { learningAssetId, anchors, restoredRef } = useReaderCore();
	const dispatch = useAppDispatch();

	useReadingCommand("report-viewed-blocks", () => {
		// Before the opening landing, what's on screen isn't where the reader will be.
		const viewed = restoredRef.current ? anchors.visibleBlocks() : null;
		if (viewed)
			dispatch(viewedBlocksReported({ learningAssetId, ...viewed }));
	});

	return children;
}

export default ViewedBlocksProvider;
