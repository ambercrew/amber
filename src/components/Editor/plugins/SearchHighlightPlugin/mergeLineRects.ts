export interface LineRect {
	top: number;
	left: number;
	right: number;
	bottom: number;
}

/** Gaps up to this many pixels between rects on a line still join, e.g. at an italic run's edge. */
const JOIN_GAP = 2;

/**
 * Joins a range's rects that share a line into one, so a box spanning several inline elements
 * (an italic word, a link) is drawn as one, not one per element plus the element's own.
 */
export function mergeLineRects(rects: LineRect[]): LineRect[] {
	const sorted = [...rects].sort((a, b) => a.top - b.top || a.left - b.left);
	const merged: LineRect[] = [];
	for (const rect of sorted) {
		const line = merged.find(
			other =>
				sameLine(other, rect) &&
				rect.left <= other.right + JOIN_GAP &&
				rect.right >= other.left - JOIN_GAP,
		);
		if (!line) {
			merged.push({ ...rect });
			continue;
		}
		line.top = Math.min(line.top, rect.top);
		line.left = Math.min(line.left, rect.left);
		line.right = Math.max(line.right, rect.right);
		line.bottom = Math.max(line.bottom, rect.bottom);
	}
	return merged;
}

/** Two rects are on one line when they overlap vertically by over half the shorter one's height. */
function sameLine(a: LineRect, b: LineRect): boolean {
	const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
	return overlap > Math.min(a.bottom - a.top, b.bottom - b.top) / 2;
}
