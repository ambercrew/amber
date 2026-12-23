import { useEffect, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import { previewElementPriorities } from "../../../api/elements/api/elementsApi";
import {
	ChangeElementPrioritiesRequestDto,
	PriorityPlanResponseDto,
} from "../../../api/elements/dto/changeElementPrioritiesDto";
import useApi from "../../../hooks/useApi";

const PREVIEW_DEBOUNCE_MS = 100;

/**
 * Where `request` would put its elements. While a newer request is worked out, the last plan stays, with
 * `current` false; there's none without a request.
 */
export function usePriorityPreview(
	request: ChangeElementPrioritiesRequestDto | null,
	listedAtEachEnd: number,
) {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const [preview, setPreview] = useState<{
		key: string;
		plan: PriorityPlanResponseDto;
	} | null>(null);
	// Compared by value, as the elements are a new array on every render.
	const key = request && JSON.stringify(request);
	const [debouncedKey] = useDebouncedValue(key, PREVIEW_DEBOUNCE_MS, {
		leading: true,
	});

	useEffect(() => {
		if (!debouncedKey) return;
		let outdated = false;
		clearErrorMessage();
		void callApi(() =>
			previewElementPriorities({
				...(JSON.parse(
					debouncedKey,
				) as ChangeElementPrioritiesRequestDto),
				listedAtEachEnd,
			}),
		).then(plan => {
			if (plan && !outdated) setPreview({ key: debouncedKey, plan });
		});
		return () => {
			outdated = true;
		};
	}, [callApi, clearErrorMessage, debouncedKey, listedAtEachEnd]);

	return {
		plan: request && preview ? preview.plan : null,
		current: preview?.key === key,
		errorMessage,
	};
}
