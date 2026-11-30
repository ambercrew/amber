import { PropsWithChildren, useCallback, useMemo } from "react";
import { ReadingPosition } from "../../../../../types/elements/readingPosition";
import { textAnchorProgress } from "../../../marks/markLogic";
import { MarksContext } from "../../../marks/marksContext";
import { useMarks } from "../../../marks/useMarks";
import { landOnBlock } from "../../core/landOnBlock";
import { useReaderCore } from "../../core/readerCoreContext";

/** Loads the learning asset's marks and handles the set/go-to mark commands. */
export default function MarksProvider({ children }: PropsWithChildren) {
	const { learningAssetId, splits, getHeight, navigate, anchors } =
		useReaderCore();

	const goTo = useCallback(
		(anchor: ReadingPosition) =>
			navigate(anchor.split, landOnBlock(anchor.block)),
		[navigate],
	);
	const progressOf = useCallback(
		(anchor: ReadingPosition) =>
			textAnchorProgress(anchor, splits, getHeight),
		[splits, getHeight],
	);
	const marks = useMarks({
		learningAssetId,
		resolveSetAnchor: anchors.resolveVisibleAnchor,
		goTo,
		progressOf,
	});
	const value = useMemo(() => ({ marks, progressOf }), [marks, progressOf]);

	return <MarksContext value={value}>{children}</MarksContext>;
}
