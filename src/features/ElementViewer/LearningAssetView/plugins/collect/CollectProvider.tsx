import { PropsWithChildren, useMemo } from "react";
import { useReadingCommand } from "../../../../../commands/readingCommands";
import useAppSelector from "../../../../../hooks/useAppSelector";
import { selectCollectedPieces } from "../../../../../stores/collectedPieces/collectedPiecesSelectors";
import {
	collectedPieceRange,
	useCollectedPieceRanges,
} from "../../../collect/useCollectedPieceRanges";
import { landOnRange } from "../../core/landOnRange";
import { useReaderCore } from "../../core/readerCoreContext";
import { CollectContext } from "./collectContext";
import { useSourceEdits } from "./useSourceEdits";

/** Shares the collected pieces' ranges and edits the source once they become an extract; scrolls to one on request. */
export default function CollectProvider({ children }: PropsWithChildren) {
	const { navigate } = useReaderCore();
	const pieces = useAppSelector(selectCollectedPieces);
	const registry = useCollectedPieceRanges();

	const registerEditor = useSourceEdits();
	const value = useMemo(
		() => ({ ranges: registry, registerEditor }),
		[registry, registerEditor],
	);

	useReadingCommand("reveal-collected-piece", ({ pieceId }) => {
		const piece = pieces.find(({ id }) => id === pieceId);
		if (piece?.source.kind !== "text") return;
		const { seq } = piece.source;
		navigate(seq, (root, scrollElement) => {
			const range = collectedPieceRange(registry, pieces, pieceId);
			// Not drawn when its text changed since, so the split's top instead.
			if (range && scrollElement) landOnRange(range, scrollElement);
			else root.scrollIntoView({ block: "start" });
		});
	});

	return <CollectContext value={value}>{children}</CollectContext>;
}
