/** What a Mantine `NumberInput` reports, or `null` while it's empty or not a number yet. */
export function parseNumberInput(value: string | number): number | null {
	if (value === "") return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}
