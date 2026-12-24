import { useCallback, useEffect, useMemo, useRef } from "react";
import { LearningAssetSplitMetaDto } from "../../../../types/elements/learningAssetSplitMetaDto";
import { ReadingPosition } from "../../../../types/elements/readingPosition";
import { isBlockInViewport } from "./blockIndexOf";
import { contentTopOf } from "./scrollGeometry";
import { ViewPosition } from "../../../../types/elements/viewPosition";
import { ViewedBlocks } from "../../../../types/elements/viewedBlocks";

interface Props {
	splits: LearningAssetSplitMetaDto[];
	/** seq of the split currently at the top of the viewport. */
	primarySeq: number;
	getContentRoot: (seq: number) => HTMLElement | undefined;
	scrollElement: HTMLElement | null;
	/** Viewport y where the visible text starts. */
	getViewportTop: () => number;
}

export interface ReadingAnchors {
	/** Records the caret's block, so actions can use it after focus moves elsewhere (e.g. the command palette). */
	trackCursor: (seq: number, block: number) => void;
	/** Records the block right-clicked to open the context menu, or `null` once it closes. */
	setMenuAnchor: (anchor: ReadingPosition | null) => void;
	/** The right-clicked block, else the caret while it's on screen, else the block at the top of the viewport. */
	resolveVisibleAnchor: () => ReadingPosition | null;
	/** The block at the top of the visible text, in the split after `primarySeq` when the header covers the rest of that one; `null` while its split is unmounted. */
	topVisibleBlock: () => ReadingPosition | null;
	/** `topVisibleBlock` plus the scroll's offset past it, which costs another layout read. */
	topVisible: () => ViewPosition | null;
	/** The first and last block on screen, across splits; `null` as for `topVisibleBlock`. */
	visibleBlocks: () => ViewedBlocks | null;
}

/**
 * Index of the first block whose bottom edge is still below the viewport top.
 * Blocks stack in order, so a binary search keeps this cheap on every scroll frame of a long split.
 */
export function topVisibleBlockIndex(
	root: HTMLElement,
	topOffset: number,
): number {
	const blocks = root.children;
	let low = 0;
	let high = blocks.length - 1;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (blocks[middle].getBoundingClientRect().bottom > topOffset + 1)
			high = middle;
		else low = middle + 1;
	}
	return Math.max(0, low);
}

/** Index of the last block whose top edge is above the viewport bottom, searched like `topVisibleBlockIndex`. */
function bottomVisibleBlockIndex(root: HTMLElement, bottom: number): number {
	const blocks = root.children;
	let low = 0;
	let high = blocks.length - 1;
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if (blocks[middle].getBoundingClientRect().top < bottom - 1)
			low = middle;
		else high = middle - 1;
	}
	return low;
}

/** Whether all of the split's blocks sit above the viewport top, e.g. behind the header. */
function endsAbove(root: HTMLElement, topOffset: number): boolean {
	const last = root.lastElementChild;
	return !!last && last.getBoundingClientRect().bottom <= topOffset + 1;
}

/** Tracks the positions a "here" action (set read point, set mark) can target: caret, right-clicked block, viewport top. */
export function useReadingAnchors({
	splits,
	primarySeq,
	getContentRoot,
	scrollElement,
	getViewportTop,
}: Props): ReadingAnchors {
	// Read the latest primary seq from inside stable callbacks.
	const primarySeqRef = useRef(primarySeq);
	useEffect(() => {
		primarySeqRef.current = primarySeq;
	}, [primarySeq]);

	// Kept valid even after focus moves elsewhere, unlike the live DOM selection.
	const lastCursorRef = useRef<ReadingPosition | null>(null);
	const trackCursor = useCallback((seq: number, block: number) => {
		lastCursorRef.current = { split: seq, block };
	}, []);

	const menuAnchorRef = useRef<ReadingPosition | null>(null);
	const setMenuAnchor = useCallback((anchor: ReadingPosition | null) => {
		menuAnchorRef.current = anchor;
	}, []);

	const topVisibleBlock = useCallback((): ReadingPosition | null => {
		const top = getViewportTop();
		let seq = primarySeqRef.current;
		let root = getContentRoot(seq);
		// The primary split touches the scroller's own top, so the header may cover what's left of it.
		let index = splits.findIndex(split => split.seq === seq);
		while (root && index + 1 < splits.length && endsAbove(root, top)) {
			index += 1;
			seq = splits[index].seq;
			root = getContentRoot(seq);
		}
		if (!root) return null;
		return { split: seq, block: topVisibleBlockIndex(root, top) };
	}, [splits, getContentRoot, getViewportTop]);

	const topVisible = useCallback((): ViewPosition | null => {
		const top = topVisibleBlock();
		if (!top) return null;
		const { split: seq, block } = top;
		const target = getContentRoot(seq)?.children[block];
		const offset =
			target && scrollElement
				? scrollElement.scrollTop - contentTopOf(target, scrollElement)
				: 0;
		return { split: seq, block, offset };
	}, [getContentRoot, scrollElement, topVisibleBlock]);

	const visibleBlocks = useCallback((): ViewedBlocks | null => {
		const first = topVisibleBlock();
		if (!first || !scrollElement) return null;
		const { bottom } = scrollElement.getBoundingClientRect();
		let last = first;
		const start = splits.findIndex(split => split.seq === first.split);
		for (const { seq } of splits.slice(start)) {
			const root = getContentRoot(seq);
			const top = root?.firstElementChild?.getBoundingClientRect().top;
			if (!root || top === undefined || top >= bottom - 1) break;
			last = { split: seq, block: bottomVisibleBlockIndex(root, bottom) };
		}
		return { first, last };
	}, [splits, getContentRoot, scrollElement, topVisibleBlock]);

	const resolveVisibleAnchor = useCallback(() => {
		if (menuAnchorRef.current) return menuAnchorRef.current;
		const caret = lastCursorRef.current;
		const root = caret && getContentRoot(caret.split);
		if (
			caret &&
			root &&
			scrollElement &&
			isBlockInViewport(
				root,
				caret.block,
				getViewportTop(),
				scrollElement.getBoundingClientRect().bottom,
			)
		) {
			return caret;
		}
		return topVisibleBlock();
	}, [getContentRoot, scrollElement, getViewportTop, topVisibleBlock]);

	return useMemo(
		() => ({
			trackCursor,
			setMenuAnchor,
			resolveVisibleAnchor,
			topVisibleBlock,
			topVisible,
			visibleBlocks,
		}),
		[
			trackCursor,
			setMenuAnchor,
			resolveVisibleAnchor,
			topVisibleBlock,
			topVisible,
			visibleBlocks,
		],
	);
}
