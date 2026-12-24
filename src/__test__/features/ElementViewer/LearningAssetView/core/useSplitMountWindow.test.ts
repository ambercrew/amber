/* eslint-disable @typescript-eslint/no-empty-function */
import { createElement, ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSplitMountWindow } from "../../../../../features/ElementViewer/LearningAssetView/core/useSplitMountWindow";
import { SCROLL_SETTLE_IN_MILLISECONDS } from "../../../../../features/ElementViewer/utils/scrollPace";
import { LearningAssetSplitMetaDto } from "../../../../../types/elements/learningAssetSplitMetaDto";
import { AppLayoutContext } from "../../../../../components/AppLayout/appLayoutContext";

function makeSplits(count: number): LearningAssetSplitMetaDto[] {
	return Array.from({ length: count }, (_, index) => ({
		seq: index,
		charCount: 10,
		blockCount: 1,
	}));
}

/**
 * The hook observes the main content area's scroll container, so it needs one
 * from `AppLayoutContext` to attach its `IntersectionObserver` to.
 */
function renderSplitMountWindow(
	props: {
		splits: LearningAssetSplitMetaDto[];
		initialSeq: number;
		keptSeqs?: number[];
	},
	scroller: HTMLElement = document.createElement("div"),
) {
	return renderHook(() => useSplitMountWindow({ keptSeqs: [], ...props }), {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(
				AppLayoutContext,
				{
					value: {
						mainScrollElement: scroller,
						visibleAreaElement: null,
					},
				},
				children,
			),
	});
}

function sorted(seqs: Set<number>): number[] {
	return [...seqs].sort((a, b) => a - b);
}

/** Lands the opening and lets the frame showing it pass, which mounts the neighbours. */
function finishOpening(result: {
	current: ReturnType<typeof useSplitMountWindow>;
}) {
	act(() => result.current.unlock());
	act(() => {
		vi.advanceTimersToNextFrame();
		vi.advanceTimersByTime(1);
	});
}

describe("useSplitMountWindow", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("Should mount only the initial split when the opening hasn't landed", () => {
		// Arrange

		const splits = makeSplits(10);

		// Act

		const { result } = renderSplitMountWindow({ splits, initialSeq: 5 });
		act(() => {
			vi.advanceTimersByTime(1000);
		});

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([5]);
	});

	it("Should mount the neighbours only after a frame when the opening lands", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 5,
		});

		// Act

		act(() => result.current.unlock());
		const atLanding = sorted(result.current.mountedSeqs);
		act(() => {
			vi.advanceTimersToNextFrame();
			vi.advanceTimersByTime(1);
		});

		// Assert

		expect(atLanding).toEqual([5]);
		expect(sorted(result.current.mountedSeqs)).toEqual([4, 5, 6]);
	});

	it("Should settle only a frame after every neighbour is ready when the opening lands", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 5,
		});
		const ready = (seq: number) => {
			act(() => void result.current.notifySplitReady(seq));
			act(() => {
				vi.advanceTimersToNextFrame();
			});
			return result.current.settled;
		};

		// Act

		const settledWhileOpening = ready(5);
		finishOpening(result);
		const settledWithOneMissing = ready(4);
		const settledWithAll = ready(6);

		// Assert

		expect([
			settledWhileOpening,
			settledWithOneMissing,
			settledWithAll,
		]).toEqual([false, false, true]);
	});

	it("Should stay settled when the window later moves onto splits that aren't ready", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 5,
		});
		finishOpening(result);
		act(() => {
			for (const seq of [4, 5, 6]) result.current.notifySplitReady(seq);
		});
		act(() => {
			vi.advanceTimersToNextFrame();
		});

		// Act

		act(() => result.current.lockTo(0));

		// Assert

		expect(result.current.settled).toBe(true);
	});

	it("Should mount the neighbours at once when the initial split doesn't exist", () => {
		// Arrange

		const splits = makeSplits(10);

		// Act

		const { result } = renderSplitMountWindow({ splits, initialSeq: 42 });

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([0, 1]);
	});

	it("Should mount a later jump's neighbours with its target when the opening has landed", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 0,
		});
		finishOpening(result);

		// Act

		act(() => result.current.lockTo(5));

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([4, 5, 6]);
	});

	it("Should also mount kept splits when they're outside the window", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 5,
			keptSeqs: [1, 9],
		});

		// Act

		finishOpening(result);

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([1, 4, 5, 6, 9]);
	});

	it("Should mount only the neighbour below when it opens on the first split", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 0,
		});

		// Act

		finishOpening(result);

		// Assert

		// NEIGHBORS is 1, so the primary split (0) plus one below it.
		expect(sorted(result.current.mountedSeqs)).toEqual([0, 1]);
	});
});

describe("useSplitMountWindow lock/unlock gating", () => {
	const originalObserver = window.IntersectionObserver;
	let observerCallback: IntersectionObserverCallback | null = null;

	class ControllableIntersectionObserver {
		constructor(callback: IntersectionObserverCallback) {
			observerCallback = callback;
		}
		observe() {}
		unobserve() {}
		disconnect() {}
		takeRecords() {
			return [];
		}
	}

	beforeEach(() => {
		vi.useFakeTimers();
		observerCallback = null;
		window.IntersectionObserver =
			ControllableIntersectionObserver as unknown as typeof IntersectionObserver;
	});

	afterEach(() => {
		vi.useRealTimers();
		window.IntersectionObserver = originalObserver;
	});

	function intersect(target: Element, isIntersecting: boolean) {
		act(() => {
			observerCallback?.(
				[{ target, isIntersecting } as IntersectionObserverEntry],
				{} as IntersectionObserver,
			);
		});
	}

	it("Should keep the window locked to the initial split until unlocked", () => {
		// Arrange

		const splits = makeSplits(10);
		const { result } = renderSplitMountWindow({ splits, initialSeq: 5 });
		const topSlot = document.createElement("div");
		act(() => {
			result.current.registerSlot(0)(topSlot);
		});

		// Act

		// The document opens at the top, so the top split reports as intersecting.
		intersect(topSlot, true);

		// Assert

		expect(result.current.primarySeq).toBe(5);
		expect(sorted(result.current.mountedSeqs)).toEqual([5]);
	});

	function makeScroller(clientHeight: number) {
		const scroller = document.createElement("div");
		Object.defineProperty(scroller, "clientHeight", {
			value: clientHeight,
		});
		return scroller;
	}

	function scrollTo(scroller: HTMLElement, top: number) {
		scroller.scrollTop = top;
		scroller.dispatchEvent(new Event("scroll"));
	}

	function renderUnlocked(initialSeq: number, scroller: HTMLElement) {
		const rendered = renderSplitMountWindow(
			{ splits: makeSplits(10), initialSeq },
			scroller,
		);
		const slots = Array.from({ length: 10 }, () =>
			document.createElement("div"),
		);
		act(() => {
			slots.forEach((slot, seq) =>
				rendered.result.current.registerSlot(seq)(slot),
			);
		});
		finishOpening(rendered.result);
		return { ...rendered, slots };
	}

	it("Should move the window at once when the new top split is already mounted", () => {
		// Arrange

		const scroller = makeScroller(1000);
		const { result, slots } = renderUnlocked(5, scroller);
		intersect(slots[5], true);

		// Act

		scrollTo(scroller, 100);
		intersect(slots[5], false);
		intersect(slots[6], true);

		// Assert

		expect(result.current.primarySeq).toBe(6);
		expect(sorted(result.current.mountedSeqs)).toEqual([5, 6, 7]);
	});

	it("Should mount the split the viewport stopped on when a jump past the window settles", () => {
		// Arrange

		const scroller = makeScroller(1000);
		const { result, slots } = renderUnlocked(5, scroller);

		// Act

		intersect(slots[0], true);

		// Assert: the top split is tracked at once, but nothing mounts while the scroll may go on.

		expect(result.current.primarySeq).toBe(0);
		expect(sorted(result.current.mountedSeqs)).toEqual([4, 5, 6]);

		// Act

		act(() => {
			vi.advanceTimersByTime(SCROLL_SETTLE_IN_MILLISECONDS);
		});

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([0, 1]);
	});

	it("Should not mount splits flown past when scrolling fast", () => {
		// Arrange

		const scroller = makeScroller(1000);
		const { result, slots } = renderUnlocked(5, scroller);
		intersect(slots[5], true);

		// Act

		scrollTo(scroller, 0);
		scrollTo(scroller, 3000);
		intersect(slots[5], false);
		intersect(slots[6], true);
		act(() => {
			vi.advanceTimersByTime(SCROLL_SETTLE_IN_MILLISECONDS / 2);
		});
		scrollTo(scroller, 6000);
		intersect(slots[6], false);
		intersect(slots[7], true);

		// Assert: still scrolling, so the window stays put.

		expect(result.current.primarySeq).toBe(7);
		expect(sorted(result.current.mountedSeqs)).toEqual([4, 5, 6]);

		// Act

		act(() => {
			vi.advanceTimersByTime(SCROLL_SETTLE_IN_MILLISECONDS);
		});

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([6, 7, 8]);
	});

	it("Should follow the viewport when a fast scroll slows to reading", () => {
		// Arrange

		const scroller = makeScroller(1000);
		const { result, slots } = renderUnlocked(5, scroller);
		intersect(slots[5], true);
		scrollTo(scroller, 0);
		scrollTo(scroller, 3000);
		intersect(slots[5], false);
		intersect(slots[6], true);

		// Act: keep scrolling slowly, faster than the settle delay, until the fast samples age out.

		for (let top = 3010; top <= 3040; top += 10) {
			act(() => {
				vi.advanceTimersByTime(40);
			});
			scrollTo(scroller, top);
		}
		act(() => {
			vi.advanceTimersByTime(20);
		});

		// Assert: the settle the last fast sample scheduled fired despite the slow scroll events after it.

		expect(sorted(result.current.mountedSeqs)).toEqual([5, 6, 7]);
	});

	it("Should mount the neighbours when the centre isn't a split", () => {
		// Arrange

		const { result } = renderSplitMountWindow({
			splits: makeSplits(10),
			initialSeq: 42,
		});
		act(() => {
			result.current.unlock();
			result.current.lockTo(42);
		});
		act(() => {
			result.current.unlock();
		});

		// Assert

		expect(sorted(result.current.mountedSeqs)).toEqual([0, 1]);
	});

	it("Should force the window onto lockTo's target, ignoring the observer until unlock", () => {
		// Arrange

		const splits = makeSplits(10);
		const { result } = renderSplitMountWindow({ splits, initialSeq: 0 });
		finishOpening(result);
		const topSlot = document.createElement("div");
		act(() => {
			result.current.registerSlot(0)(topSlot);
		});

		// Act

		act(() => {
			result.current.lockTo(5);
		});

		// Assert: locking in takes effect immediately.

		expect(result.current.primarySeq).toBe(5);
		expect(sorted(result.current.mountedSeqs)).toEqual([4, 5, 6]);

		// Act: the viewport hasn't caught up, so the observer still reports the old top split;
		// this must not override the lock.

		intersect(topSlot, true);

		// Assert

		expect(result.current.primarySeq).toBe(5);

		// Act: once released, the observer drives `primarySeq` again.

		act(() => {
			result.current.unlock();
		});
		intersect(topSlot, true);

		// Assert

		expect(result.current.primarySeq).toBe(0);
	});
});
