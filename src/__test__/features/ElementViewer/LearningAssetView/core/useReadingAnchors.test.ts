import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	topVisibleBlockIndex,
	useReadingAnchors,
} from "../../../../../features/ElementViewer/LearningAssetView/core/useReadingAnchors";
import { viewportTop } from "../../../../../features/ElementViewer/LearningAssetView/core/viewportTop";
import { LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX } from "../../../../../features/ElementViewer/LearningAssetView/core/learningAssetViewConstants";

const VIEWPORT_BOTTOM_IN_PX = 768;
const ABOVE_VIEWPORT = { top: -200, bottom: -100 };
const IN_VIEWPORT = {
	top: LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX + 10,
	bottom: LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX + 100,
};

/** A stand-in editable root whose blocks sit at the given vertical spans. */
function makeRoot(spans: { top: number; bottom: number }[]): HTMLElement {
	const root = document.createElement("div");
	for (const span of spans) {
		const block = document.createElement("p");
		block.getBoundingClientRect = () => span as DOMRect;
		root.appendChild(block);
	}
	return root;
}

function renderAnchors(root: HTMLElement, nextRoot?: HTMLElement) {
	// Spans the window like the app's, with the header covering its top.
	const scrollElement = document.createElement("div");
	scrollElement.style.scrollPaddingTop = `${LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX}px`;
	scrollElement.getBoundingClientRect = () =>
		({ top: 0, bottom: VIEWPORT_BOTTOM_IN_PX }) as DOMRect;
	return renderHook(() =>
		useReadingAnchors({
			splits: [2, 3].map(seq => ({ seq, charCount: 100, blockCount: 1 })),
			primarySeq: 2,
			getContentRoot: seq => ({ 2: root, 3: nextRoot })[seq],
			scrollElement,
			getViewportTop: () => viewportTop(scrollElement, false),
		}),
	);
}

describe("useReadingAnchors", () => {
	it("Should resolve to the right-clicked block when the menu is open", () => {
		// Arrange

		const { result } = renderAnchors(makeRoot([IN_VIEWPORT, IN_VIEWPORT]));
		act(() => {
			result.current.trackCursor(2, 0);
			result.current.setMenuAnchor({ split: 2, block: 1 });
		});

		// Act

		const anchor = result.current.resolveVisibleAnchor();

		// Assert

		expect(anchor).toEqual({ split: 2, block: 1 });
	});

	it("Should resolve to the caret when it is on screen", () => {
		// Arrange

		const { result } = renderAnchors(makeRoot([IN_VIEWPORT, IN_VIEWPORT]));
		act(() => {
			result.current.trackCursor(2, 1);
		});

		// Act

		const anchor = result.current.resolveVisibleAnchor();

		// Assert

		expect(anchor).toEqual({ split: 2, block: 1 });
	});

	it("Should resolve to the top visible block when the caret is scrolled off screen", () => {
		// Arrange

		const { result } = renderAnchors(
			makeRoot([ABOVE_VIEWPORT, IN_VIEWPORT, IN_VIEWPORT]),
		);
		act(() => {
			result.current.trackCursor(2, 0);
		});

		// Act

		const anchor = result.current.resolveVisibleAnchor();

		// Assert

		expect(anchor).toEqual({ split: 2, block: 1 });
	});

	it("Should tell the first and last block on screen when they're in different splits", () => {
		// Arrange

		const belowViewport = {
			top: VIEWPORT_BOTTOM_IN_PX + 10,
			bottom: VIEWPORT_BOTTOM_IN_PX + 100,
		};
		const { result } = renderAnchors(
			makeRoot([ABOVE_VIEWPORT, IN_VIEWPORT]),
			makeRoot([IN_VIEWPORT, IN_VIEWPORT, belowViewport]),
		);

		// Act

		const viewed = result.current.visibleBlocks();

		// Assert

		expect(viewed).toEqual({
			first: { split: 2, block: 1 },
			last: { split: 3, block: 1 },
		});
	});

	it("Should resolve to the next split's first block when the header covers the rest of the top split", () => {
		// Arrange

		const behindHeader = {
			top: -100,
			bottom: LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX - 20,
		};
		const { result } = renderAnchors(
			makeRoot([ABOVE_VIEWPORT, behindHeader]),
			makeRoot([IN_VIEWPORT]),
		);

		// Act

		const top = result.current.topVisibleBlock();

		// Assert

		expect(top).toEqual({ split: 3, block: 0 });
	});

	it("Should resolve to no block when the header covers the top split and the next one is unmounted", () => {
		// Arrange

		const { result } = renderAnchors(makeRoot([ABOVE_VIEWPORT]));

		// Act

		const top = result.current.topVisibleBlock();

		// Assert

		expect(top).toBeNull();
	});

	describe("topVisibleBlockIndex", () => {
		/** Blocks 100px tall, stacked from the given top. */
		function stackedRoot(count: number, top = 0): HTMLElement {
			return makeRoot(
				Array.from({ length: count }, (_, i) => ({
					top: top + i * 100,
					bottom: top + (i + 1) * 100,
				})),
			);
		}

		it.each([
			[0, 0],
			[98, 0],
			[99, 1],
			[100, 1],
			[150, 1],
			[49_950, 499],
		])(
			"Should return the first block reaching below the top when the top offset is %i",
			(topOffset, expected) => {
				// Arrange

				const root = stackedRoot(1000);

				// Act

				const actual = topVisibleBlockIndex(root, topOffset);

				// Assert

				expect(actual).toBe(expected);
			},
		);

		it("Should return the last block when every block is above the top", () => {
			// Arrange

			const root = stackedRoot(5, -1000);

			// Act

			const actual = topVisibleBlockIndex(root, 0);

			// Assert

			expect(actual).toBe(4);
		});

		it("Should return 0 when there are no blocks", () => {
			// Arrange

			const root = stackedRoot(0);

			// Act

			const actual = topVisibleBlockIndex(root, 0);

			// Assert

			expect(actual).toBe(0);
		});
	});
});
