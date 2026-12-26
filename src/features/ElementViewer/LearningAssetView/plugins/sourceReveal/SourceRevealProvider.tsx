import { PropsWithChildren, useEffect, useEffectEvent, useState } from "react";
import { notifications } from "@mantine/notifications";
import { useLocation } from "react-router";
import { findLearningAssetHighlights } from "../../../../../api/elements/api/elementsApi";
import { readSpotNavigationState } from "../../../../../types/elements/spotNavigationState";
import useApi from "../../../../../hooks/useApi";
import { landOnBlock } from "../../core/landOnBlock";
import { ReadingPosition } from "../../../../../types/elements/readingPosition";
import { useReaderCore } from "../../core/readerCoreContext";
import { positionOfBlock } from "./positionOfBlock";

/** Scrolls to the highlight or block an opening asks for, such as the passage a card was made from or an AI link's. */
export default function SourceRevealProvider({ children }: PropsWithChildren) {
	const { learningAssetId, splits, navigate } = useReaderCore();
	const location = useLocation();
	const { revealHighlightOf, revealBlock } = readSpotNavigationState(
		location.state,
	);
	// Back or forward to an entry already revealed returns to where it was left (`anchors`) instead.
	const [revealedKeys] = useState(() => new Set<string>());
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	useEffect(() => {
		if (!errorMessage) return;
		notifications.show({
			message: `Couldn't find the passage. ${errorMessage}`,
			color: "red",
		});
		clearErrorMessage();
	}, [errorMessage, clearErrorMessage]);
	// An event, so `navigate` changing identity while the asset opens can't cancel the lookup.
	const reveal = useEffectEvent((position: ReadingPosition) =>
		navigate(position.split, landOnBlock(position.block)),
	);

	useEffect(() => {
		// Runs once per navigation (`location.key`), not on re-renders.
		if (!revealHighlightOf || revealedKeys.has(location.key)) return;
		let cancelled = false;
		void callApi(() =>
			findLearningAssetHighlights(learningAssetId, revealHighlightOf),
		).then(positions => {
			if (cancelled || !positions?.length) return;
			revealedKeys.add(location.key);
			reveal(positions[0]);
		});
		return () => {
			cancelled = true;
		};
	}, [
		callApi,
		learningAssetId,
		location.key,
		revealHighlightOf,
		revealedKeys,
	]);

	const revealBlockAt = useEffectEvent((block: number) => {
		const position = positionOfBlock(splits, block);
		if (position) reveal(position);
	});
	useEffect(() => {
		if (revealBlock === undefined || revealedKeys.has(location.key)) return;
		revealedKeys.add(location.key);
		revealBlockAt(revealBlock);
	}, [location.key, revealBlock, revealedKeys]);

	return children;
}
