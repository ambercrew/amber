import { PropsWithChildren, useEffect, useMemo, useState } from "react";
import { SearchHighlightRegistry } from "../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { useReadingCommand } from "../../../../../commands/readingCommands";
import useAppSelector from "../../../../../hooks/useAppSelector";
import {
	selectCollectedPieces,
	selectHoveredPieceId,
} from "../../../../../stores/collectedPieces/collectedPiecesSelectors";
import { landOnRange } from "../../core/landOnRange";
import { useReaderCore } from "../../core/readerCoreContext";
import { CollectContext, collectRangesKey } from "./collectContext";
import { useSourceEdits } from "./useSourceEdits";

/** Shares the collected pieces' ranges and edits the source once they become an extract; scrolls to one on request. */
export default function CollectProvider({ children }: PropsWithChildren) {
	const { navigate } = useReaderCore();
	const pieces = useAppSelector(selectCollectedPieces);
	const hoveredPieceId = useAppSelector(selectHoveredPieceId);
	const [registry] = useState(() => new SearchHighlightRegistry());

	const registerSplit = useSourceEdits();
	const value = useMemo(
		() => ({ ranges: registry, registerSplit }),
		[registry, registerSplit],
	);

	// A split marks the hovered piece itself; with none hovered, nothing is.
	useEffect(() => {
		if (hoveredPieceId === null) registry.setCurrent(null);
	}, [hoveredPieceId, registry]);

	useReadingCommand("reveal-collected-piece", ({ pieceId }) => {
		const piece = pieces.find(({ id }) => id === pieceId);
		if (piece?.source.kind !== "text") return;
		const { seq } = piece.source;
		// A split draws its pieces in list order, so this is the piece's range among them.
		const index = pieces
			.filter(
				({ source }) => source.kind === "text" && source.seq === seq,
			)
			.findIndex(({ id }) => id === pieceId);
		navigate(seq, (root, scrollElement) => {
			const range = registry.getRanges(collectRangesKey(seq))?.[index];
			// Not drawn when its text changed since, so the split's top instead.
			if (range && scrollElement) landOnRange(range, scrollElement);
			else root.scrollIntoView({ block: "start" });
		});
	});

	return <CollectContext value={value}>{children}</CollectContext>;
}
