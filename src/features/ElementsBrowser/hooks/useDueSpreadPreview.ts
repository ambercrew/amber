import { useEffect, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import { previewDueSpread } from "../../../api/study/api/studyApi";
import {
	DueSpreadPlanResponseDto,
	PreviewDueSpreadRequestDto,
} from "../../../api/study/dto/dueSpreadDto";
import useApi from "../../../hooks/useApi";

const PREVIEW_DEBOUNCE_MS = 100;

/** How spreading `request`'s elements would turn out; the last answer stays while a newer one is worked out. */
export function useDueSpreadPreview(
	request: PreviewDueSpreadRequestDto | null,
) {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const [plan, setPlan] = useState<DueSpreadPlanResponseDto | null>(null);
	// Compared by value, as the elements are a new array on every render.
	const [key] = useDebouncedValue(
		request && JSON.stringify(request),
		PREVIEW_DEBOUNCE_MS,
		{ leading: true },
	);

	useEffect(() => {
		if (!key) return;
		let outdated = false;
		clearErrorMessage();
		void callApi(() =>
			previewDueSpread(JSON.parse(key) as PreviewDueSpreadRequestDto),
		).then(next => {
			if (next && !outdated) setPlan(next);
		});
		return () => {
			outdated = true;
		};
	}, [callApi, clearErrorMessage, key]);

	return { plan, errorMessage };
}
