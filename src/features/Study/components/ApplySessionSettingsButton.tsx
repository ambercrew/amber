import { useEffect, useState } from "react";
import { Button } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { countDueElements } from "../../../api/study/api/studyApi";
import { StudyScopeDto } from "../../../api/study/dto/studyScopeDto";
import useApi from "../../../hooks/useApi";

/** Typing a number of days asks for its count once, not at every digit. */
const COUNT_DELAY_MS = 200;

/** Applies the session settings, saying how many elements a session with them holds. */
export default function ApplySessionSettingsButton({
	studyScope,
	daysAhead,
	loading,
	onClick,
}: {
	studyScope: StudyScopeDto | null;
	daysAhead: number | null;
	loading: boolean;
	onClick: () => void;
}) {
	const { callApi } = useApi();
	// Left out until it's known, and when it couldn't be counted, as applying works without it.
	const [count, setCount] = useState<number | null>(null);
	const [countedDays] = useDebouncedValue(daysAhead, COUNT_DELAY_MS);

	useEffect(() => {
		let isStale = false;
		void callApi(() =>
			countDueElements({ studyScope, daysAhead: countedDays }),
		).then(result => {
			if (!isStale) setCount(result ?? null);
		});
		return () => {
			isStale = true;
		};
	}, [callApi, studyScope, countedDays]);

	return (
		<Button onClick={onClick} loading={loading}>
			{count === null ? "Apply" : `Apply (${count.toLocaleString()})`}
		</Button>
	);
}
