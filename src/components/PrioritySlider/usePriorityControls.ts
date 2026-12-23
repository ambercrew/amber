import { useEffect, useRef, useState } from "react";
import { resolvePriority } from "../../api/elements/api/elementsApi";
import {
	PriorityTargetDto,
	ResolvedPriorityResponseDto,
} from "../../api/elements/dto/resolvePriorityDto";
import useApi from "../../hooks/useApi";
import { ElementId } from "../../types/elements/elementId";

interface PickedPriority {
	position: number;
	percentile: number | null;
}

interface UsePriorityControlsOptions {
	/** `null` for an element not created yet. */
	elementId: ElementId | null;
	/** The saved position, shown unless the user is picking another. */
	position: number;
	/** The saved percentile, if known, shown until the backend has worked it out. */
	percentile?: number;
	/** Saves the picked position; `position` should be up to date once it's done. */
	onCommit: (position: number) => void | Promise<void>;
}

/**
 * The state behind `PrioritySlider`, whose positions and percentiles the backend converts; callers decide what
 * committing means (saving at once in `PriorityModal`, holding the value in the import).
 */
export function usePriorityControls({
	elementId,
	position: savedPosition,
	percentile: savedPercentile,
	onCommit,
}: UsePriorityControlsOptions) {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const [saved, setSaved] = useState<ResolvedPriorityResponseDto | null>(
		null,
	);
	/** What the user picked, until it's saved. */
	const [picked, setPicked] = useState<PickedPriority | null>(null);
	const latestPick = useRef(0);
	const shownPick = useRef(0);

	const position = picked?.position ?? savedPosition;
	const percentile =
		picked?.percentile ?? saved?.percentile ?? savedPercentile ?? null;

	useEffect(() => {
		let outdated = false;
		void callApi(() =>
			resolvePriority({
				elementId,
				target: { type: "position", position: savedPosition },
			}),
		).then(result => {
			if (result && !outdated) setSaved(result);
		});
		return () => {
			outdated = true;
		};
	}, [callApi, elementId, savedPosition, savedPercentile]);

	/** Shows `next` while the backend works out `target`, then saves it if `commit`, unless another pick follows. */
	async function pick(
		next: PickedPriority,
		target: PriorityTargetDto,
		commit: boolean,
	) {
		const request = ++latestPick.current;
		const isLatest = () => request === latestPick.current;
		setPicked(next);

		const result = await callApi(() =>
			resolvePriority({ elementId, target }),
		);
		if (!result) {
			if (isLatest()) setPicked(null);
			return;
		}
		// Answers can arrive out of order; an earlier one's percentile still shows during a long drag.
		if (request < shownPick.current) return;
		shownPick.current = request;
		clearErrorMessage();
		if (!isLatest()) {
			setPicked(
				current =>
					current && { ...current, percentile: result.percentile },
			);
			return;
		}
		setPicked(result);
		if (!commit) return;

		const committed = await callApi(async () => {
			await onCommit(result.position);
			return true;
		});
		if (!isLatest()) return;
		if (committed) setSaved(result);
		setPicked(null);
	}

	function pickPosition(next: number, commit: boolean) {
		void pick(
			{ position: next, percentile },
			{ type: "position", position: next },
			commit,
		);
	}

	function handlePercentileChange(value: string | number) {
		const next = Number(value) || 0;
		void pick(
			{ position, percentile: next },
			{ type: "percentile", percentile: next },
			true,
		);
	}

	return {
		position,
		percentile,
		percentileStep: saved?.percentileStep,
		errorMessage,
		handlePositionChange: (value: string | number) =>
			pickPosition(Number(value) || 1, true),
		handlePercentileChange,
		handleSliderChange: (value: number) => pickPosition(value, false),
		handleSliderChangeEnd: (value: number) => pickPosition(value, true),
	};
}
