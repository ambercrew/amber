import dayjs from "dayjs";

// Made once, as a new format per table cell slows scrolling. Both name the month, so a date never reads two ways.
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });

/** Whether the system's times are written with AM and PM. */
export const usesTwelveHourClock =
	dateTimeFormat.resolvedOptions().hour12 ?? false;

/** "Dec 31, 2026", in the system's own order. A date without a time is taken as a local one. */
export function formatDate(date: string | Date): string {
	return dayFormat.format(dayjs(date).toDate());
}

/** "Dec 31, 2026, 12:23 PM", in the system's own order and clock. */
export function formatDateTime(date: string | Date): string {
	return dateTimeFormat.format(dayjs(date).toDate());
}

/** "12:23:05 PM", in the system's own clock, for something that just happened. */
export function formatTime(date: string | Date): string {
	return timeFormat.format(dayjs(date).toDate());
}
