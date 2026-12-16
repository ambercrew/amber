import { useCallback, useEffect, useRef, useState } from "react";

/** What the headroom observes: a scrolling element, or anything that scrolls like one and fires `scroll`. */
export interface HeadroomScroller extends EventTarget {
	readonly scrollTop: number;
	readonly scrollHeight: number;
}

export interface UseElementHeadroomInput {
	/** Scroll container to observe; stays pinned while it is null. */
	element: HeadroomScroller | null;
	/** Number in px at which the element should be fixed. */
	fixedAt?: number;
	/** Number of px to scroll to fully reveal or hide the element. */
	scrollDistance?: number;
}

export interface UseElementHeadroomReturnValue {
	/** True when the element is at least partially visible. */
	pinned: boolean;
	/**
	 * Ignores scroll events until they've stopped for `quietMs`, as one zoom can scroll several
	 * times (the browser clamping `scrollTop`, then the plugin recentering).
	 */
	pause: (quietMs?: number) => void;
}

const HEADROOM_HIDE_EVENT = "headroom:hide";
const HEADROOM_SHOW_EVENT = "headroom:show";
// How long after the last scroll a jump counts as finished, so a smooth scroll's events don't move it.
const JUMP_QUIET_MS = 150;
// How long to wait for a jump's first scroll, which a PDF only applies once its pages lay out.
const JUMP_SCROLL_WAIT_MS = 1000;
/** What the reader scrolls with; caught on the window, as a PDF's scroller isn't an element. */
export const READER_INPUT_EVENTS = ["wheel", "pointerdown", "keydown"] as const;

/** Hides the chrome observing `element` after a jump, unless the jump landed within `fixedAt` of the top. */
export function hideHeadroom(element: HeadroomScroller) {
	element.dispatchEvent(new Event(HEADROOM_HIDE_EVENT));
}

/** Shows the chrome observing `element` after a jump, wherever it landed, until the reader scrolls down. */
export function showHeadroom(element: HeadroomScroller) {
	element.dispatchEvent(new Event(HEADROOM_SHOW_EVENT));
}

/**
 * Mantine's `useHeadroom` for an element rather than the window: chrome shows within `fixedAt` of the top,
 * and below that takes `scrollDistance` px to hide or reveal, carried across direction changes.
 */
export function useElementHeadroom({
	element,
	fixedAt = 0,
	scrollDistance = 70,
}: UseElementHeadroomInput): UseElementHeadroomReturnValue {
	// Progress (0 = hidden, 1 = shown) changes every scroll frame, so only the boolean is state;
	// otherwise everything under the caller (the whole App) re-renders while the header slides.
	const [pinned, setPinned] = useState(true);

	const previousScrollTop = useRef(0);
	const previousScrollHeight = useRef(0);
	const previouslyFixed = useRef(true);
	const previouslyScrollingUp = useRef(false);
	const directionChangeScrollTop = useRef(0);
	const progressAtDirectionChange = useRef(1);
	const suppressed = useRef(false);
	const suppressQuietMs = useRef(300);
	const suppressTimeout = useRef<number | undefined>(undefined);

	const pause = useCallback((quietMs = 300) => {
		suppressed.current = true;
		suppressQuietMs.current = quietMs;
		window.clearTimeout(suppressTimeout.current);
		suppressTimeout.current = window.setTimeout(() => {
			suppressed.current = false;
		}, quietMs);
	}, []);

	useEffect(() => {
		if (!element) return;

		// Restarts tracking from wherever the jump ends: shown if asked, or if it ends within `fixedAt`.
		let jump: { shown: boolean } | null = null;
		let jumpTimeout: number | undefined;
		const settle = (shown: boolean) => {
			const { scrollTop } = element;
			const fixed = scrollTop <= fixedAt;
			const pinnedAfter = fixed || shown;
			previousScrollTop.current = scrollTop;
			previousScrollHeight.current = element.scrollHeight;
			previouslyFixed.current = fixed;
			previouslyScrollingUp.current = false;
			directionChangeScrollTop.current = scrollTop;
			progressAtDirectionChange.current = pinnedAfter ? 1 : 0;
			setPinned(pinnedAfter);
		};
		const endJumpAfter = (ms: number) => {
			window.clearTimeout(jumpTimeout);
			jumpTimeout = window.setTimeout(() => {
				jump = null;
			}, ms);
		};
		const startJump = (shown: boolean) => {
			jump = { shown };
			settle(shown);
			endJumpAfter(JUMP_SCROLL_WAIT_MS);
		};
		const onHide = () => startJump(false);
		const onShow = () => startJump(true);
		// Else the reader's own scroll would count as the jump's, holding the chrome over the text.
		const onReaderInput = () => {
			if (!jump?.shown) return;
			window.clearTimeout(jumpTimeout);
			jump = null;
		};

		const onScroll = () => {
			// Checked before `suppressed`, so a zoom's pause can't swallow the jump's scroll.
			if (jump) {
				settle(jump.shown);
				endJumpAfter(JUMP_QUIET_MS);
				return;
			}
			// Skip programmatic scrolls (resize, or `pause` from a caller),
			// resyncing so the next real scroll's delta starts from here.
			if (suppressed.current) {
				window.clearTimeout(suppressTimeout.current);
				suppressTimeout.current = window.setTimeout(() => {
					suppressed.current = false;
				}, suppressQuietMs.current);
				previousScrollTop.current = element.scrollTop;
				previousScrollHeight.current = element.scrollHeight;
				return;
			}

			// Content resized (e.g. a split mounting above), so the browser may have moved scrollTop to keep
			// the reader in place; that shift isn't the reader scrolling, so it neither hides nor reveals.
			if (element.scrollHeight !== previousScrollHeight.current) {
				previousScrollHeight.current = element.scrollHeight;
				// New content can clamp the scroller into the fixed zone (e.g. opening a short element), where the chrome always shows.
				if (element.scrollTop <= fixedAt) {
					previousScrollTop.current = element.scrollTop;
					previouslyFixed.current = true;
					previouslyScrollingUp.current = false;
					directionChangeScrollTop.current = element.scrollTop;
					progressAtDirectionChange.current = 1;
					setPinned(true);
					return;
				}
				directionChangeScrollTop.current +=
					element.scrollTop - previousScrollTop.current;
				previousScrollTop.current = element.scrollTop;
				return;
			}

			const { scrollTop } = element;
			const scrollingUp = scrollTop < previousScrollTop.current;
			previousScrollTop.current = scrollTop;

			const fixed = scrollTop <= fixedAt;

			if (previouslyFixed.current !== fixed) {
				previouslyFixed.current = fixed;
				previouslyScrollingUp.current = scrollingUp;
				directionChangeScrollTop.current = fixed ? scrollTop : fixedAt;
				progressAtDirectionChange.current = 1;
			} else if (
				!fixed &&
				previouslyScrollingUp.current !== scrollingUp
			) {
				progressAtDirectionChange.current = progressAt(
					scrollTop,
					previouslyScrollingUp.current,
					directionChangeScrollTop.current,
					progressAtDirectionChange.current,
					scrollDistance,
				);
				previouslyScrollingUp.current = scrollingUp;
				directionChangeScrollTop.current = scrollTop;
			}

			setPinned(
				fixed ||
					progressAt(
						scrollTop,
						scrollingUp,
						directionChangeScrollTop.current,
						progressAtDirectionChange.current,
						scrollDistance,
					) > 0,
			);
		};

		const onResize = () => pause(300);

		previousScrollHeight.current = element.scrollHeight;
		onScroll();
		element.addEventListener("scroll", onScroll, { passive: true });
		element.addEventListener(HEADROOM_HIDE_EVENT, onHide);
		element.addEventListener(HEADROOM_SHOW_EVENT, onShow);
		window.addEventListener("resize", onResize);
		READER_INPUT_EVENTS.forEach(type =>
			window.addEventListener(type, onReaderInput, {
				capture: true,
				passive: true,
			}),
		);

		return () => {
			element.removeEventListener("scroll", onScroll);
			element.removeEventListener(HEADROOM_HIDE_EVENT, onHide);
			element.removeEventListener(HEADROOM_SHOW_EVENT, onShow);
			window.removeEventListener("resize", onResize);
			READER_INPUT_EVENTS.forEach(type =>
				window.removeEventListener(type, onReaderInput, {
					capture: true,
				}),
			);
			window.clearTimeout(jumpTimeout);
		};
	}, [element, fixedAt, scrollDistance, pause]);

	// While there is no scroller yet nothing can be scrolled away, so the
	// chrome reads as revealed regardless of the last known state.
	return { pinned: !element || pinned, pause };
}

/** Progress reached after scrolling from `origin` to `scrollTop`, clamped to 0..1. */
function progressAt(
	scrollTop: number,
	scrollingUp: boolean,
	origin: number,
	progressAtOrigin: number,
	scrollDistance: number,
) {
	const traveled = Math.abs(scrollTop - origin) / scrollDistance;

	return scrollingUp
		? Math.min(progressAtOrigin + traveled, 1)
		: Math.max(progressAtOrigin - traveled, 0);
}
