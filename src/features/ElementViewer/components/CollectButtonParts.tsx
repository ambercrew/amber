import { useEffect, useState } from "react";
import { addListener } from "@reduxjs/toolkit";
import { useTimeout } from "@mantine/hooks";
import { CollectedIcon, CollectIcon } from "../../../config/icons";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { pieceCollected } from "../../../stores/collectedPieces/collectedPiecesReducer";

const FEEDBACK_IN_MILLISECONDS = 1500;

/** Whether a piece was collected a moment ago, by the button or its shortcut. */
function useJustCollected() {
	const dispatch = useAppDispatch();
	const [justCollected, setJustCollected] = useState(false);
	const { start, clear } = useTimeout(
		() => setJustCollected(false),
		FEEDBACK_IN_MILLISECONDS,
	);
	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: pieceCollected,
					effect: () => {
						setJustCollected(true);
						clear();
						start();
					},
				}),
			),
		[dispatch, start, clear],
	);
	return justCollected;
}

/** Collect's icon, a check for a moment after collecting. */
export function CollectButtonIcon({ size }: { size?: number }) {
	return useJustCollected() ? (
		<CollectedIcon size={size} color="var(--mantine-color-green-text)" />
	) : (
		<CollectIcon size={size} />
	);
}

/** Collect's label, "Added" for a moment after collecting. */
export function CollectButtonLabel() {
	return (
		<span aria-live="polite">
			{useJustCollected() ? "Added" : "Collect"}
		</span>
	);
}
