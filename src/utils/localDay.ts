import dayjs from "dayjs";

/** The user's current calendar day, as `YYYY-MM-DD`. */
export function localToday(): string {
	return dayjs().format("YYYY-MM-DD");
}

/** Local midnight of the day `date` falls on. */
export function startOfLocalDay(date: string | Date): Date {
	return dayjs(date).startOf("day").toDate();
}

/** Calendar days from `from` to `to`, whatever their times: negative when `to` is on an earlier day. */
export function daysBetween(from: string | Date, to: string | Date): number {
	// Rounded, as a day whose midnight a clock change skips is an hour short.
	return Math.round(
		dayjs(to).startOf("day").diff(dayjs(from).startOf("day"), "day", true),
	);
}
