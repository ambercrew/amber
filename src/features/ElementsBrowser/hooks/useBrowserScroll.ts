import { useEffect, useLayoutEffect, useRef, useState } from "react";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { browserLeft } from "../../../stores/elementsBrowser/elementsBrowserReducer";
import { selectElementsBrowser } from "../../../stores/elementsBrowser/elementsBrowserSelectors";

/** The virtualized rows take a few frames to lay out, until when the table is too short to scroll. */
const MAX_RESTORE_FRAMES = 30;

/** Returns the results' `scroller` to where it was when left, once they're `ready`. */
export function useBrowserScroll(ready: boolean, scroller: HTMLElement | null) {
	const dispatch = useAppDispatch();
	const { scrollTop, resets } = useAppSelector(selectElementsBrowser);
	const [initialScrollTop] = useState(scrollTop);
	const [initialResets] = useState(resets);
	const restored = useRef(false);

	useEffect(() => {
		if (!ready || !scroller || restored.current) return;
		if (initialScrollTop === 0) {
			restored.current = true;
			return;
		}
		let framesLeft = MAX_RESTORE_FRAMES;
		let frame = requestAnimationFrame(function restore() {
			scroller.scrollTop = initialScrollTop;
			framesLeft -= 1;
			// Compared with a margin, as browsers round `scrollTop` on scaled displays.
			restored.current =
				Math.abs(scroller.scrollTop - initialScrollTop) < 1 ||
				framesLeft === 0;
			if (!restored.current) frame = requestAnimationFrame(restore);
		});
		return () => cancelAnimationFrame(frame);
	}, [ready, scroller, initialScrollTop]);

	// A layout effect's cleanup runs before the page is taken out, which would clamp `scrollTop`.
	useLayoutEffect(() => {
		if (!scroller) return;
		return () => {
			// Left before its results came: it's still meant to be where it was.
			if (!restored.current) return;
			dispatch(
				browserLeft({
					resets: initialResets,
					value: scroller.scrollTop,
				}),
			);
		};
	}, [dispatch, scroller, initialResets]);
}
