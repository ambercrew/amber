import { useRef } from "react";
import { useInterval } from "@mantine/hooks";
import { localToday } from "../utils/localDay";

/** Checked often rather than timed to midnight, as timers stand still while the device sleeps. */
const CHECK_INTERVAL_MS = 30_000;

/** Calls `onNewDay` once the user's calendar day has changed, also when the device slept through midnight. */
export function useNewDay(onNewDay: () => void) {
	const day = useRef(localToday());

	useInterval(
		() => {
			const today = localToday();
			if (today === day.current) return;
			day.current = today;
			onNewDay();
		},
		CHECK_INTERVAL_MS,
		{ autoInvoke: true },
	);
}
