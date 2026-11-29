/** "1 result", "3 results": a search's result count as the Browser and query builder show it. */
export function resultCountLabel(count: number): string {
	return count === 1 ? "1 result" : `${count} results`;
}
