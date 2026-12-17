import { useEffect } from "react";
import { addListener } from "@reduxjs/toolkit";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import { collectedPiecesCommitted } from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { usePdfHighlights } from "./pdfHighlightsContext";

/** Shows the collected pieces' highlights once their extract exists. Collecting them already moved the read point. */
export function usePdfCollectedPiecesCommit() {
	const dispatch = useAppDispatch();
	const { addHighlights } = usePdfHighlights();

	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: collectedPiecesCommitted,
					effect: ({ payload: { pdfHighlights } }) => {
						if (pdfHighlights.length === 0) return;
						addHighlights(pdfHighlights, true);
					},
				}),
			),
		[dispatch, addHighlights],
	);
}
