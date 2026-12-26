/** "1 result", "3 results" or "2 of 3 selected": a search's result count as the Browser and query builder show it. */
export function resultCountLabel(count: number, selectedCount = 0): string {
	if (selectedCount > 0) {
		return selectedCount === count && count > 1
			? `All ${count} selected`
			: `${selectedCount} of ${count} selected`;
	}
	return count === 1 ? "1 result" : `${count} results`;
}

/** The number of results as a `SecondaryText`: only the number on a small screen. */
export function resultCountText(count: number) {
	return { text: resultCountLabel(count), shortText: count.toLocaleString() };
}
