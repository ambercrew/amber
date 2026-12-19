import { useEffect, useState } from "react";
import { SearchHighlightRegistry } from "../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectHoveredPieceId } from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { CollectedPiece } from "../../../types/elements/collectedPiece";

/** The key the editor of split `seq` registers its pieces' ranges under. */
export const collectRangesKey = (seq: number) => `collect-${seq}`;

/** A view's own registry of its collected pieces' ranges, painted by a `SearchHighlightOverlay`. */
export function useCollectedPieceRanges(): SearchHighlightRegistry {
	const hoveredPieceId = useAppSelector(selectHoveredPieceId);
	const [registry] = useState(() => new SearchHighlightRegistry());

	// An editor marks the hovered piece itself; with none hovered, nothing is.
	useEffect(() => {
		if (hoveredPieceId === null) registry.setCurrent(null);
	}, [hoveredPieceId, registry]);

	return registry;
}

/** Where a collected piece is drawn; nothing while its editor isn't live or once its text changed. */
export function collectedPieceRange(
	registry: SearchHighlightRegistry,
	pieces: CollectedPiece[],
	pieceId: string,
): Range | null {
	const piece = pieces.find(({ id }) => id === pieceId);
	if (piece?.source.kind !== "text") return null;
	const { seq } = piece.source;
	// An editor draws its pieces in list order, so this is the piece's range among them.
	const index = pieces
		.filter(({ source }) => source.kind === "text" && source.seq === seq)
		.indexOf(piece);
	return registry.getRanges(collectRangesKey(seq))?.[index] ?? null;
}
