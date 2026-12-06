/** Room kept between a revealed range and the edges of what's visible. */
const REVEAL_MARGIN_IN_PX = 16;

/**
 * Smoothly scrolls the least that shows viewport y's `top` to `bottom` between the header and the footer
 * (and above an on-screen keyboard); a range too tall for that lands with its top showing.
 */
export function revealRange(
	scrollElement: HTMLElement,
	top: number,
	bottom: number,
) {
	const rect = scrollElement.getBoundingClientRect();
	const style = getComputedStyle(scrollElement);
	// The header's space, not `viewportTop`, as scrolling up may bring the header back over the range.
	const visibleTop =
		rect.top +
		(parseFloat(style.scrollPaddingTop) || 0) +
		REVEAL_MARGIN_IN_PX;
	const keyboardTop = window.visualViewport
		? window.visualViewport.offsetTop + window.visualViewport.height
		: Infinity;
	const visibleBottom =
		Math.min(
			rect.bottom - (parseFloat(style.scrollPaddingBottom) || 0),
			keyboardTop,
		) - REVEAL_MARGIN_IN_PX;

	const tooTall = bottom - top > visibleBottom - visibleTop;
	const delta =
		top < visibleTop || tooTall
			? top - visibleTop
			: Math.max(0, bottom - visibleBottom);
	if (Math.abs(delta) < 1) return;
	scrollElement.scrollBy({ top: delta, behavior: "smooth" });
}
