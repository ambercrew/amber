/** Whether the user dragged the selection from its end back towards its start. */
export function isBackwardSelection(selection: Selection, range: Range) {
	return (
		!range.collapsed &&
		(selection.anchorNode !== range.startContainer ||
			selection.anchorOffset !== range.startOffset)
	);
}

function visibleRects(range: Range) {
	return Array.from(range.getClientRects()).filter(
		rect => rect.width > 0 || rect.height > 0,
	);
}

/** The bounds of the line `edge` is on. */
function lineBounds(rects: DOMRect[], edge: DOMRect) {
	const line = rects.filter(
		rect => Math.abs(rect.top - edge.top) < edge.height / 2,
	);
	return {
		left: Math.min(...line.map(rect => rect.left)),
		right: Math.max(...line.map(rect => rect.right)),
		top: Math.min(...line.map(rect => rect.top)),
		bottom: Math.max(...line.map(rect => rect.bottom)),
	};
}

/**
 * A zero-width rect at the selection's moving end, a line tall, so the menu stays near the pointer and
 * on screen when the other end has scrolled away.
 */
export function selectionEndRect(range: Range, backward: boolean): DOMRect {
	const rects = visibleRects(range);
	const edge = backward ? rects[0] : rects[rects.length - 1];
	if (!edge) return range.getBoundingClientRect();

	const line = lineBounds(rects, edge);

	const caret = range.cloneRange();
	caret.collapse(backward);
	const caretRect = caret.getBoundingClientRect();
	// A caret at a line boundary can measure empty, so fall back to that end of the line.
	const hasCaret = caretRect.width > 0 || caretRect.height > 0;
	const x = hasCaret ? caretRect.left : backward ? line.left : line.right;

	return new DOMRect(x, line.top, 0, line.bottom - line.top);
}

/** Where a paragraph's triple click puts the menu, relative to the selection, so it holds as the page scrolls. */
export interface TripleClickAnchor {
	offsetX: number;
	offsetY: number;
	/** Beside the clicked line instead of the paragraph's end, which was out of view. */
	besideLine: boolean;
}

export function tripleClickAnchor(
	range: Range,
	{ clientX, clientY }: { clientX: number; clientY: number },
	visibleBottom: number,
): TripleClickAnchor {
	const { left, top } = range.getBoundingClientRect();
	return {
		offsetX: clientX - left,
		offsetY: clientY - top,
		besideLine: selectionEndRect(range, false).bottom > visibleBottom,
	};
}

/** A zero-width rect under the pointer of a triple click, on the paragraph's last line or the clicked one. */
export function tripleClickRect(
	range: Range,
	{ offsetX, offsetY, besideLine }: TripleClickAnchor,
): DOMRect {
	const { left, top } = range.getBoundingClientRect();
	const x = left + offsetX;
	const end = selectionEndRect(range, false);
	if (!besideLine) return new DOMRect(x, end.top, 0, end.height);

	const y = top + offsetY;
	const distance = (rect: DOMRect) =>
		Math.max(rect.top - y, y - rect.bottom, 0);
	const rects = visibleRects(range);
	if (rects.length === 0) return end;
	const clicked = rects.reduce((nearest, rect) =>
		distance(rect) < distance(nearest) ? rect : nearest,
	);
	const line = lineBounds(rects, clicked);
	return new DOMRect(x, line.top, 0, line.bottom - line.top);
}
