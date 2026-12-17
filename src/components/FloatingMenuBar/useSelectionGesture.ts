import { useCallback, useEffect, useRef } from "react";

// Long enough to hold through the next Shift+arrow press.
const KEYBOARD_PAUSE_IN_MILLISECONDS = 250;
// Long enough for a third click to follow.
const DOUBLE_CLICK_PAUSE_IN_MILLISECONDS = 200;
const MULTI_CLICK_INTERVAL_IN_MILLISECONDS = 500;
const MULTI_CLICK_DISTANCE_IN_PX = 5;

export interface ClientPoint {
	clientX: number;
	clientY: number;
}

/** How the latest selection was made, which decides when and where its menu opens. */
interface SelectionGesture {
	/**
	 * How long the menu waits before opening: until a pause when selecting with the keyboard, briefly after a
	 * double click, which may become a triple one, and not at all after a drag.
	 */
	getOpenDelay: () => number;
	/** Where a triple click was made, as the paragraph it selects may end far from there; `null` for any other gesture. */
	getTripleClick: () => ClientPoint | null;
}

export function useSelectionGesture(): SelectionGesture {
	const delayRef = useRef(0);
	const tripleClickRef = useRef<ClientPoint | null>(null);

	useEffect(() => {
		let last = { time: -Infinity, x: 0, y: 0, count: 0 };
		// Counted here, as a canceled `pointerdown` brings no `mousedown` with its count.
		const handlePointerDown = ({
			timeStamp,
			clientX,
			clientY,
		}: PointerEvent) => {
			const repeated =
				timeStamp - last.time < MULTI_CLICK_INTERVAL_IN_MILLISECONDS &&
				Math.abs(clientX - last.x) < MULTI_CLICK_DISTANCE_IN_PX &&
				Math.abs(clientY - last.y) < MULTI_CLICK_DISTANCE_IN_PX;
			const count = repeated ? last.count + 1 : 1;
			last = { time: timeStamp, x: clientX, y: clientY, count };
			delayRef.current =
				count === 2 ? DOUBLE_CLICK_PAUSE_IN_MILLISECONDS : 0;
			tripleClickRef.current = count >= 3 ? { clientX, clientY } : null;
		};
		const handleKeyDown = () => {
			delayRef.current = KEYBOARD_PAUSE_IN_MILLISECONDS;
			tripleClickRef.current = null;
		};
		// Captured, as a menu or a page may keep its own presses to itself.
		document.addEventListener("pointerdown", handlePointerDown, true);
		document.addEventListener("keydown", handleKeyDown, true);
		return () => {
			document.removeEventListener(
				"pointerdown",
				handlePointerDown,
				true,
			);
			document.removeEventListener("keydown", handleKeyDown, true);
		};
	}, []);

	return {
		getOpenDelay: useCallback(() => delayRef.current, []),
		getTripleClick: useCallback(() => tripleClickRef.current, []),
	};
}
