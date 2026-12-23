import { useEffect, useState } from "react";
import { resolvePriority } from "../../../api/elements/api/elementsApi";
import useApi from "../../../hooks/useApi";

/** The percentile a new element at `position` gets, `null` until known; `total` is the queue it joins. */
export function useNewElementPercentile(
	position: number | null,
	total: number | null,
): number | null {
	const { callApi } = useApi();
	const [percentile, setPercentile] = useState<number | null>(null);

	useEffect(() => {
		if (position === null || total === null) return;
		let outdated = false;
		void callApi(() =>
			resolvePriority({
				elementId: null,
				target: { type: "position", position },
			}),
		).then(resolved => {
			if (!outdated) setPercentile(resolved?.percentile ?? null);
		});
		return () => {
			outdated = true;
		};
	}, [callApi, position, total]);

	return percentile;
}
