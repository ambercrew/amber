import { createElement, ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppLayoutContext } from "../../../../../components/AppLayout/appLayoutContext";
import { landOnBlock } from "../../../../../features/ElementViewer/LearningAssetView/core/landOnBlock";
import {
	Land,
	useSplitNavigator,
} from "../../../../../features/ElementViewer/LearningAssetView/core/useSplitNavigator";
import { LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX } from "../../../../../features/ElementViewer/LearningAssetView/core/learningAssetViewConstants";
import { LearningAssetSplitMetaDto } from "../../../../../types/elements/learningAssetSplitMetaDto";
import { ReadingPosition } from "../../../../../types/elements/readingPosition";

/** A stand-in editable root with `blockCount` top-level block children. */
function makeRoot(blockCount: number): HTMLElement {
	const root = document.createElement("div");
	for (let i = 0; i < blockCount; i++) {
		root.appendChild(document.createElement("p"));
	}
	return root;
}

const SPLITS: LearningAssetSplitMetaDto[] = [1, 2, 3, 4, 5].map(seq => ({
	seq,
	charCount: 0,
	blockCount: 5,
}));
const SPLIT_HEIGHT_IN_PX = 1000;

function renderNavigator(overrides: {
	initial: ReadingPosition;
	initialLand?: Land;
	getContentRoot: (seq: number) => HTMLElement | undefined;
	lockTo?: () => void;
	unlock?: () => void;
	scrollElement?: HTMLElement | null;
}) {
	const {
		initial,
		initialLand,
		getContentRoot,
		lockTo = vi.fn(),
		unlock = vi.fn(),
		scrollElement = null,
	} = overrides;
	return renderHook(
		() =>
			useSplitNavigator({
				splits: SPLITS,
				initial,
				initialLand,
				getContentRoot,
				getHeight: () => SPLIT_HEIGHT_IN_PX,
				lockTo,
				unlock,
			}),
		{
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(
					AppLayoutContext,
					{
						value: {
							mainScrollElement: scrollElement,
							visibleAreaElement: null,
						},
					},
					children,
				),
		},
	);
}

/** Navigates like "go to read point" does: to a block, scrolled to the top. */
function goTo(
	navigate: ReturnType<typeof useSplitNavigator>["navigate"],
	target: ReadingPosition,
) {
	navigate(target.split, landOnBlock(target.block));
}

describe("useSplitNavigator", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("holding the landing", () => {
		let resize: () => void;
		const disconnect = vi.fn();

		beforeEach(() => {
			vi.stubGlobal(
				"ResizeObserver",
				class {
					constructor(callback: () => void) {
						resize = callback;
					}
					observe = vi.fn();
					disconnect = disconnect;
				},
			);
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		function renderHeld() {
			const land = vi.fn<Land>();
			const rendered = renderNavigator({
				initial: { split: 2, block: 1 },
				initialLand: land,
				getContentRoot: () => makeRoot(3),
			});
			rendered.result.current.holdLandingRef(
				document.createElement("div"),
			);
			return { ...rendered, land };
		}

		function finishOpening({ result }: ReturnType<typeof renderHeld>) {
			act(() => {
				result.current.notifySplitReady(2);
				vi.runAllTimers();
			});
		}

		it("Should land again as the opening did when the stack's height changes", () => {
			// Arrange

			const rendered = renderHeld();
			finishOpening(rendered);

			// Act

			resize();

			// Assert

			expect(rendered.land).toHaveBeenCalledTimes(2);
			expect(rendered.land).toHaveBeenLastCalledWith(
				expect.any(HTMLElement),
				null,
				true,
			);
		});

		it("Should put the block back exactly where it landed when repeated landings round differently", () => {
			// Arrange

			const rendered = renderHeld();
			const stack = document.createElement("div");
			rendered.result.current.holdLandingRef(stack);
			let landedTop = 56.4;
			const block = document.createElement("p");
			block.getBoundingClientRect = () =>
				({
					top: landedTop + (parseFloat(stack.style.top) || 0),
				}) as DOMRect;
			rendered.land.mockReturnValue(block);
			finishOpening(rendered);

			// Act

			const tops = [55.8, 56.1, 55.8].map(rounded => {
				landedTop = rounded;
				resize();
				return block.getBoundingClientRect().top;
			});

			// Assert

			for (const top of tops) expect(top).toBeCloseTo(56.4);
			expect(parseFloat(stack.style.top)).toBeCloseTo(0.6);
		});

		it("Should not nudge the stack when the block is off by more than rounding", () => {
			// Arrange

			const rendered = renderHeld();
			const stack = document.createElement("div");
			rendered.result.current.holdLandingRef(stack);
			let landedTop = 56;
			const block = document.createElement("p");
			block.getBoundingClientRect = () => ({ top: landedTop }) as DOMRect;
			rendered.land.mockReturnValue(block);
			finishOpening(rendered);

			// Act

			landedTop = 300;
			resize();

			// Assert

			expect(stack.style.top).toBe("");
		});

		it("Should not land when the stack's height changes before the opening has landed", () => {
			// Arrange

			const { land } = renderHeld();

			// Act

			resize();

			// Assert

			expect(land).not.toHaveBeenCalled();
		});

		it.each(["wheel", "pointerdown", "keydown"])(
			"Should leave the view alone when the reader has acted with %s",
			type => {
				// Arrange

				const rendered = renderHeld();
				finishOpening(rendered);

				// Act

				window.dispatchEvent(new Event(type));
				resize();

				// Assert

				expect(rendered.land).toHaveBeenCalledTimes(1);
			},
		);

		it("Should not hold the landing when the reader acted before it", () => {
			// Arrange

			const rendered = renderHeld();
			window.dispatchEvent(new Event("wheel"));
			finishOpening(rendered);

			// Act

			resize();

			// Assert

			expect(rendered.land).toHaveBeenCalledTimes(1);
		});

		it("Should hold the latest landing when a navigation follows the opening", () => {
			// Arrange

			const rendered = renderHeld();
			finishOpening(rendered);
			const later = vi.fn<Land>();
			act(() => rendered.result.current.navigate(2, later));

			// Act

			resize();

			// Assert

			expect(rendered.land).toHaveBeenCalledTimes(1);
			expect(later).toHaveBeenCalledTimes(2);
		});
	});

	describe("opened", () => {
		it("Should open only once the read point has been landed on when there is one", () => {
			// Arrange

			const root = makeRoot(3);
			(root.children[1] as HTMLElement).scrollIntoView = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 2, block: 1 },
				getContentRoot: () => root,
			});
			const before = result.current.opened;

			// Act

			act(() => {
				result.current.notifySplitReady(2);
				vi.runAllTimers();
			});

			// Assert

			expect(before).toBe(false);
			expect(result.current.opened).toBe(true);
		});

		it.each([
			["there is no read point", { split: 0, block: 0 }],
			["the read point's split is gone", { split: 99, block: 3 }],
		])("Should be open from the start when %s", (_case, initial) => {
			// Arrange & Act

			const { result } = renderNavigator({
				initial,
				getContentRoot: () => undefined,
			});

			// Assert

			expect(result.current.opened).toBe(true);
		});
	});

	describe("restore on open", () => {
		it("Should not restore when the ready split is not the target split", () => {
			// Arrange

			const root = makeRoot(3);
			const scrollIntoView = vi.fn();
			(root.children[0] as HTMLElement).scrollIntoView = scrollIntoView;
			const unlock = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 2, block: 0 },
				getContentRoot: () => root,
				unlock,
			});

			// Act

			act(() => {
				result.current.notifySplitReady(1);
				vi.runAllTimers();
			});

			// Assert

			expect(scrollIntoView).not.toHaveBeenCalled();
			expect(result.current.restoredRef.current).toBe(false);
			expect(unlock).not.toHaveBeenCalled();
		});

		it("Should land with the initial landing instead of the read point when one is given", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[2] as HTMLElement).scrollIntoView = scrollIntoView;
			const initialLand = vi.fn<Land>();
			const { result } = renderNavigator({
				initial: { split: 3, block: 2 },
				initialLand,
				getContentRoot: () => root,
			});

			// Act

			act(() => {
				result.current.notifySplitReady(3);
				vi.runAllTimers();
			});

			// Assert

			expect(initialLand).toHaveBeenCalledWith(root, null, true);
			expect(scrollIntoView).not.toHaveBeenCalled();
			expect(result.current.restoredRef.current).toBe(true);
		});

		it("Should scroll the saved block into view and mark restored when the target split is ready", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[2] as HTMLElement).scrollIntoView = scrollIntoView;
			const unlock = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 3, block: 2 },
				getContentRoot: () => root,
				unlock,
			});

			// Act

			act(() => {
				result.current.notifySplitReady(3);
				vi.runAllTimers();
			});

			// Assert

			expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
			expect(result.current.restoredRef.current).toBe(true);
			expect(unlock).toHaveBeenCalledTimes(1);
		});

		it("Should defer the scroll a frame so Lexical has painted the block rects", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[2] as HTMLElement).scrollIntoView = scrollIntoView;
			const { result } = renderNavigator({
				initial: { split: 3, block: 2 },
				getContentRoot: () => root,
			});

			// Act

			act(() => {
				result.current.notifySplitReady(3);
			});

			// Assert

			expect(scrollIntoView).not.toHaveBeenCalled();
			expect(result.current.restoredRef.current).toBe(false);
		});

		it("Should restore only once when the target split becomes ready again", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[2] as HTMLElement).scrollIntoView = scrollIntoView;
			const { result } = renderNavigator({
				initial: { split: 3, block: 2 },
				getContentRoot: () => root,
			});

			// Act

			act(() => {
				result.current.notifySplitReady(3);
				vi.runAllTimers();
			});
			act(() => {
				result.current.notifySplitReady(3);
				vi.runAllTimers();
			});

			// Assert

			expect(scrollIntoView).toHaveBeenCalledTimes(1);
		});

		it("Should not scroll but should mark restored when the saved read point is the very start", () => {
			// Arrange

			const root = makeRoot(3);
			const scrollIntoView = vi.fn();
			(root.children[0] as HTMLElement).scrollIntoView = scrollIntoView;
			const unlock = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => root,
				unlock,
			});

			// Act

			act(() => {
				result.current.notifySplitReady(0);
				vi.runAllTimers();
			});

			// Assert

			expect(scrollIntoView).not.toHaveBeenCalled();
			expect(result.current.restoredRef.current).toBe(true);
			expect(unlock).toHaveBeenCalledTimes(1);
		});
	});

	describe("navigate", () => {
		it("Should scroll immediately when the target split is already mounted", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[3] as HTMLElement).scrollIntoView = scrollIntoView;
			const lockTo = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => root,
				lockTo,
			});

			// Act

			act(() => {
				goTo(result.current.navigate, { split: 2, block: 3 });
			});

			// Assert

			expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
			expect(lockTo).not.toHaveBeenCalled();
		});

		it("Should drop an earlier pending jump when a later one lands on an already mounted split", () => {
			// Arrange

			const mountedRoot = makeRoot(5);
			const lateRoot = makeRoot(5);
			const lateScroll = vi.fn();
			(lateRoot.children[1] as HTMLElement).scrollIntoView = lateScroll;
			const roots = new Map<number, HTMLElement>([[2, mountedRoot]]);
			const unlock = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: seq => roots.get(seq),
				unlock,
			});
			act(() => {
				goTo(result.current.navigate, { split: 5, block: 1 });
			});

			// Act

			act(() => {
				goTo(result.current.navigate, { split: 2, block: 3 });
			});
			roots.set(5, lateRoot);
			act(() => {
				result.current.notifySplitReady(5);
				vi.runAllTimers();
			});

			// Assert

			expect(lateScroll).not.toHaveBeenCalled();
			expect(unlock).toHaveBeenCalledTimes(1);
		});

		it("Should wait for the split to be ready when navigating to a split that's still mounting", () => {
			// Arrange

			const root = makeRoot(5);
			const restoreScroll = vi.fn();
			const laterLand = vi.fn();
			(root.children[2] as HTMLElement).scrollIntoView = restoreScroll;
			const { result } = renderNavigator({
				initial: { split: 3, block: 2 },
				getContentRoot: () => root,
			});

			// Act

			act(() => {
				result.current.navigate(3, laterLand);
			});
			const landedEarly = laterLand.mock.calls.length;
			act(() => {
				result.current.notifySplitReady(3);
				vi.runAllTimers();
			});

			// Assert

			expect(landedEarly).toBe(0);
			expect(laterLand).toHaveBeenCalledWith(root, null, true);
			expect(restoreScroll).not.toHaveBeenCalled();
		});

		it("Should force the target split into the mount window when it isn't mounted yet", () => {
			// Arrange

			const lockTo = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => undefined,
				lockTo,
			});

			// Act

			act(() => {
				goTo(result.current.navigate, { split: 5, block: 1 });
			});

			// Assert

			expect(lockTo).toHaveBeenCalledWith(5);
		});

		it("Should defer the scroll a frame once the forced split reports ready, not scroll synchronously", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[1] as HTMLElement).scrollIntoView = scrollIntoView;
			// Unmounted at `navigate`, mounted by `notifySplitReady`, as a split forced into the window
			// swaps its placeholder for an editor.
			const state: { root?: HTMLElement } = {};
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => state.root,
			});

			// Act

			act(() => {
				goTo(result.current.navigate, { split: 5, block: 1 });
			});
			state.root = root;
			act(() => {
				result.current.notifySplitReady(5);
			});

			// Assert: not yet scrolled — still waiting on the deferred frame.

			expect(scrollIntoView).not.toHaveBeenCalled();

			// Act

			act(() => {
				vi.runAllTimers();
			});

			// Assert

			expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
		});

		it("Should release the jump once the forced split's scroll lands", () => {
			// Arrange

			const root = makeRoot(5);
			const state: { root?: HTMLElement } = {};
			const unlock = vi.fn();
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => state.root,
				unlock,
			});

			// Act

			act(() => {
				goTo(result.current.navigate, { split: 5, block: 1 });
			});
			state.root = root;
			act(() => {
				result.current.notifySplitReady(5);
				vi.runAllTimers();
			});

			// Assert

			expect(unlock).toHaveBeenCalledTimes(1);
		});

		it("Should ignore a ready split that isn't the pending goto target, and still resolve the real one", () => {
			// Arrange

			const root = makeRoot(5);
			const scrollIntoView = vi.fn();
			(root.children[1] as HTMLElement).scrollIntoView = scrollIntoView;
			const state: { root?: HTMLElement } = {};
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => state.root,
			});

			// Act: force split 5 into the window, then some unrelated split
			// (e.g. a neighbour dragged in by the mount window) reports ready.

			act(() => {
				goTo(result.current.navigate, { split: 5, block: 1 });
			});
			state.root = root;
			act(() => {
				result.current.notifySplitReady(2);
				vi.runAllTimers();
			});

			// Assert: the unrelated split's readiness didn't consume the pending goto.

			expect(scrollIntoView).not.toHaveBeenCalled();

			// Act: the actual target split reports ready.

			act(() => {
				result.current.notifySplitReady(5);
				vi.runAllTimers();
			});

			// Assert

			expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
		});
		it("Should pre-scroll to the split's estimated offset when it isn't mounted yet", () => {
			// Arrange

			const scrollElement = document.createElement("div");
			const scrollTo = vi.fn();
			scrollElement.scrollTo = scrollTo;
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => undefined,
				scrollElement,
			});

			// Act

			act(() => {
				result.current.navigate(3, vi.fn());
			});

			// Assert

			expect(scrollTo).toHaveBeenCalledWith({
				top:
					2 * SPLIT_HEIGHT_IN_PX -
					LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX,
				behavior: "instant",
			});
		});

		it("Should not pre-scroll when the split is already mounted", () => {
			// Arrange

			const scrollElement = document.createElement("div");
			const scrollTo = vi.fn();
			scrollElement.scrollTo = scrollTo;
			const land = vi.fn();
			const root = makeRoot(1);
			const { result } = renderNavigator({
				initial: { split: 0, block: 0 },
				getContentRoot: () => root,
				scrollElement,
			});

			// Act

			act(() => {
				result.current.navigate(3, land);
			});

			// Assert

			expect(scrollTo).not.toHaveBeenCalled();
			expect(land).toHaveBeenCalledWith(root, scrollElement, false);
		});

		it("Should mark restored when a navigation replaced the pending restore before it landed", () => {
			// Arrange

			const state: { root?: HTMLElement } = {};
			const { result } = renderNavigator({
				initial: { split: 2, block: 1 },
				getContentRoot: () => state.root,
			});

			// Act

			act(() => {
				goTo(result.current.navigate, { split: 5, block: 1 });
			});
			state.root = makeRoot(5);
			act(() => {
				result.current.notifySplitReady(5);
				vi.runAllTimers();
			});

			// Assert

			expect(result.current.restoredRef.current).toBe(true);
		});
	});
});
