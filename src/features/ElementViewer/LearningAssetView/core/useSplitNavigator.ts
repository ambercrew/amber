import { RefObject, useCallback, useRef, useState } from "react";
import { LearningAssetSplitMetaDto } from "../../../../types/elements/learningAssetSplitMetaDto";
import { ReadingPosition } from "../../../../types/elements/readingPosition";
import { isNoReadPoint } from "../../readPoint/readingPosition";
import { useMainScrollElement } from "../../../../components/AppLayout/appLayoutContext";
import { estimateOffsetBeforeSplit } from "./heights/estimateCumulativeOffset";
import { LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX } from "./learningAssetViewConstants";
import { landOnBlock } from "./landOnBlock";

/** Scrolls to whatever the caller is after, once `root` (the split's live editor root) is available; `opening` is set for the view's first landing, which keeps the header shown. */
export type Land = (
	root: HTMLElement,
	scrollElement: HTMLElement | null,
	opening?: boolean,
) => void;

export type Navigate = (seq: number, land: Land) => void;

interface Props {
	splits: LearningAssetSplitMetaDto[];
	/** Read point to restore to on open. */
	initial: ReadingPosition;
	/** Lands the open on `initial.split` in place of scrolling `initial.block` to the top. */
	initialLand?: Land;
	getContentRoot: (seq: number) => HTMLElement | undefined;
	getHeight: (seq: number, charCount: number) => number;
	/** Forces a split into the mount window so `notifySplitReady` will eventually fire for it. */
	lockTo: (seq: number) => void;
	/** Resumes viewport-observer-driven mount-window tracking after a jump. */
	unlock: () => void;
}

interface ReturnValue {
	/** Flipped to `true` once the first navigation (normally restoring the read point on open) has landed. */
	restoredRef: RefObject<boolean>;
	/** `restoredRef` for rendering; `true` from the start when there's nowhere to land, so the text only waits for a jump. */
	opened: boolean;
	/** Scrolls into split `seq`, mounting it first if it isn't live yet. */
	navigate: Navigate;
	/** Called when a split's editor content has mounted; runs the navigation waiting on it, if any. */
	notifySplitReady: (seq: number) => void;
}

interface PendingNavigation {
	seq: number;
	/** `null` means just wait for readiness: the learning asset opened at its very start. */
	land: Land | null;
}

/** The single way to scroll in a learning asset: mounts the split if needed, then lands a frame after its editor is ready. */
export function useSplitNavigator({
	splits,
	initial,
	initialLand,
	getContentRoot,
	getHeight,
	lockTo,
	unlock,
}: Props): ReturnValue {
	const restoredRef = useRef(false);
	const scroller = useMainScrollElement();
	// Seeded with the saved read point; the mount window already starts locked onto its split.
	const pendingRef = useRef<PendingNavigation | null>({
		seq: initial.split,
		land:
			initialLand ??
			(isNoReadPoint(initial) ? null : landOnBlock(initial.block)),
	});

	const [opened, setOpened] = useState(
		() =>
			(!initialLand && isNoReadPoint(initial)) ||
			!splits.some(split => split.seq === initial.split),
	);

	const finish = useCallback(() => {
		restoredRef.current = true;
		setOpened(true);
		unlock();
	}, [unlock]);

	const notifySplitReady = useCallback(
		(seq: number) => {
			const pending = pendingRef.current;
			if (pending?.seq !== seq) return;
			pendingRef.current = null;
			const { land } = pending;
			if (!land) {
				finish();
				return;
			}
			requestAnimationFrame(() => {
				const root = getContentRoot(seq);
				if (root) land(root, scroller, !restoredRef.current);
				finish();
			});
		},
		[getContentRoot, finish, scroller],
	);

	const navigate = useCallback<Navigate>(
		(seq, land) => {
			// The split is still mounting: swap in this landing and keep waiting for it to be ready.
			if (pendingRef.current?.seq === seq) {
				pendingRef.current = { seq, land };
				return;
			}
			const root = getContentRoot(seq);
			if (root) {
				// Drop any older pending jump so it can't override this one when its split mounts.
				if (pendingRef.current) {
					pendingRef.current = null;
					finish();
				}
				land(root, scroller);
				return;
			}
			// Pre-scroll to the split's estimated offset while it mounts, so a long jump doesn't visibly snap.
			const offset = estimateOffsetBeforeSplit(splits, seq, getHeight);
			scroller?.scrollTo({
				top: Math.max(
					0,
					offset - LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX,
				),
				behavior: "instant",
			});
			pendingRef.current = { seq, land };
			lockTo(seq);
		},
		[getContentRoot, finish, splits, getHeight, scroller, lockTo],
	);

	return { restoredRef, opened, navigate, notifySplitReady };
}
