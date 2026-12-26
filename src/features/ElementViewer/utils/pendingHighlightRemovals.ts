import { ReadingCommandOf } from "../../../commands/readingCommands";

export type HighlightRemoval = Omit<
	ReadingCommandOf<"remove-highlights">,
	"type"
>;

const storageKey = (elementId: string) =>
	`pending-highlight-removals.${elementId}`;

function load(elementId: string): HighlightRemoval[] {
	try {
		const saved = JSON.parse(
			localStorage.getItem(storageKey(elementId)) ?? "[]",
		) as unknown;
		return Array.isArray(saved) ? (saved as HighlightRemoval[]) : [];
	} catch {
		return [];
	}
}

/** Keeps a removal no open view could take, until the element is opened again. */
export function addPendingHighlightRemoval(
	elementId: string,
	removal: HighlightRemoval,
) {
	try {
		localStorage.setItem(
			storageKey(elementId),
			JSON.stringify([...load(elementId), removal]),
		);
	} catch {
		// Full storage only leaves the highlights, which can be removed by hand.
	}
}

/** Hands over the removals kept for an element, which are then its view's to carry out. */
export function takePendingHighlightRemovals(
	elementId: string,
): HighlightRemoval[] {
	const removals = load(elementId);
	localStorage.removeItem(storageKey(elementId));
	return removals;
}
