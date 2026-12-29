import { daysBetween, startOfLocalDay } from "./localDay";

export function formatRelativeDueDate(due: string): string {
	const dueDate = new Date(due);
	const now = new Date();
	const diffMs = dueDate.getTime() - now.getTime();

	if (diffMs <= 0) return "Today";

	const diffDays = daysBetween(now, dueDate);
	// Due from the start of a day means that whole day, however soon it begins.
	const isDueAllDay =
		startOfLocalDay(dueDate).getTime() === dueDate.getTime();
	if (diffDays === 1 && isDueAllDay) return "Tomorrow";

	const diffMinutes = Math.round(diffMs / 60_000);
	if (diffMinutes < 60) {
		return `In ${diffMinutes} minute${diffMinutes === 1 ? "" : "s"}`;
	}

	if (diffDays <= 0) {
		const diffHours = Math.round(diffMs / 3_600_000);
		return `In ${diffHours} hour${diffHours === 1 ? "" : "s"}`;
	}
	if (diffDays === 1) return "Tomorrow";
	return `In ${diffDays} days`;
}
