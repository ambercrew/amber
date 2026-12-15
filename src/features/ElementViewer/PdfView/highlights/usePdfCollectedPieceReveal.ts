import { useStore } from "react-redux";
import { useReadingCommand } from "../../../../commands/readingCommands";
import { RootState } from "../../../../stores/store";
import { selectCollectedPieces } from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import { usePdfCore } from "../core/pdfCoreContext";

/** Scrolls to the first region of a collected PDF piece on request. */
export function usePdfCollectedPieceReveal() {
	const store = useStore<RootState>();
	const { goToPage } = usePdfCore();

	useReadingCommand("reveal-collected-piece", ({ pieceId }) => {
		const piece = selectCollectedPieces(store.getState()).find(
			({ id }) => id === pieceId,
		);
		if (piece?.source.kind !== "pdf") return;
		const [first] = piece.source.regions;
		if (first) goToPage(first.pageIndex + 1, { rect: first.rect });
	});
}
