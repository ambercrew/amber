import { useTimeout } from "@mantine/hooks";
import { observeElementOffset, Virtualizer } from "@tanstack/react-virtual";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** How long after the last jump rows are shown in full again. */
const SETTLE_MS = 100;

/**
 * Whether a virtualized list is scrolled so fast, as by dragging its scrollbar, that every step shows
 * all new rows, so they can be `DeferredRow`s. Pass `observeElementOffset` to its `useVirtualizer`.
 */
export function useFastScroll<TItem extends Element>() {
	const [fastScrolling, setFastScrolling] = useState(false);
	const last = useRef({ offset: 0, jumpedAt: -Infinity });
	const { start, clear } = useTimeout(
		() => setFastScrolling(false),
		SETTLE_MS,
	);

	const observeOffset = useCallback(
		(
			virtualizer: Virtualizer<HTMLElement, TItem>,
			onOffset: (offset: number, isScrolling: boolean) => void,
		) =>
			observeElementOffset(virtualizer, (offset, isScrolling) => {
				const { offset: lastOffset, jumpedAt } = last.current;
				const viewportHeight = virtualizer.scrollRect?.height ?? 0;
				const jumped =
					viewportHeight > 0 &&
					Math.abs(offset - lastOffset) > viewportHeight;
				last.current.offset = offset;
				if (!jumped) {
					onOffset(offset, isScrolling);
					return;
				}

				const now = performance.now();
				last.current.jumpedAt = now;
				// A single jump, like the Home key's or to a row, shows its rows at once.
				if (now - jumpedAt > SETTLE_MS) {
					onOffset(offset, isScrolling);
					return;
				}
				clear();
				start();
				// In one render, or the new rows would first mount in full.
				flushSync(() => {
					setFastScrolling(true);
					onOffset(offset, isScrolling);
				});
			}),
		[start, clear],
	);

	return { fastScrolling, observeElementOffset: observeOffset };
}
