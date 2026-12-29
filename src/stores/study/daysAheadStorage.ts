/** The days to study ahead, so they survive a restart; about this device's next session, so they don't sync. */

const KEY = "study.daysAhead";

export function loadDaysAhead(): number | null {
	const stored = Number(localStorage.getItem(KEY));
	// Guards against a hand-edited value.
	return Number.isInteger(stored) && stored > 0 ? stored : null;
}

export function saveDaysAhead(daysAhead: number | null): void {
	try {
		if (daysAhead) localStorage.setItem(KEY, String(daysAhead));
		else localStorage.removeItem(KEY);
	} catch {
		// Ignore quota failures — the choice just won't survive a restart.
	}
}
