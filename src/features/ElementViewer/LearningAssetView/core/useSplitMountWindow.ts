import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { LEARNING_ASSET_SPLIT_MOUNT_NEIGHBORS } from "./learningAssetViewConstants";
import { useTopVisibleSlot } from "./useTopVisibleSlot";
import { LearningAssetSplitMetaDto } from "../../../../types/elements/learningAssetSplitMetaDto";
import { useMainScrollElement } from "../../../../components/AppLayout/appLayoutContext";
import {
	createScrollSampler,
	SCROLL_SETTLE_IN_MILLISECONDS,
} from "../../utils/scrollPace";

interface Props {
	splits: LearningAssetSplitMetaDto[];
	/** Split to mount initially, locked there until `unlock` is called. */
	initialSeq: number;
	/** Splits that stay live wherever the window is (`ReaderCore.keepMounted`). */
	keptSeqs: readonly number[];
}

interface ReturnValue {
	/** seqs that should currently render a live editor: the window's centre, its neighbours (once the opening has landed) and the kept ones. */
	mountedSeqs: Set<number>;
	/** seq of the split currently at the top of the viewport. */
	primarySeq: number;
	/** Ref callback for each slot's root element, observed for viewport entry. */
	registerSlot: (seq: number) => (element: Element | null) => void;
	/**
	 * Forces the mount window onto `seq` and locks it until `unlock`, as the
	 * still-stale scroll position would override it at once.
	 */
	lockTo: (seq: number) => void;
	/** Resumes viewport-observer-driven tracking after a `lockTo`. */
	unlock: () => void;
	/** `true` for good once the opening's neighbours are live too, so the splits around the reader have their real heights. */
	settled: boolean;
	/** Called once a mounted split's editor has content. Returns whether it's the split at the viewport top, outside a landing jump. */
	notifySplitReady: (seq: number) => boolean;
}

function windowAround(
	splits: LearningAssetSplitMetaDto[],
	centerSeq: number,
	reach: number,
): Set<number> {
	const mounted = new Set<number>();
	const centerIndex = splits.findIndex(split => split.seq === centerSeq);
	const center = centerIndex === -1 ? 0 : centerIndex;
	for (let i = center - reach; i <= center + reach; i++) {
		if (i >= 0 && i < splits.length) mounted.add(splits[i].seq);
	}
	return mounted;
}

/** Mounts a centre split plus fixed neighbours as live editors; the centre follows the viewport top, but only once a fast scroll settles. */
export function useSplitMountWindow({
	splits,
	initialSeq,
	keptSeqs,
}: Props): ReturnValue {
	const scroller = useMainScrollElement();
	const [primarySeq, setPrimarySeq] = useState(initialSeq);
	// Read from timers and callbacks, which `primarySeq` would reach a render late.
	const latestPrimaryRef = useRef(initialSeq);
	const [centerSeq, setCenterSeq] = useState(initialSeq);
	// The neighbours wait for the opening to show, as building three editors at once would hold it up.
	// Without the initial split there's no landing to wait for.
	const [opening, setOpening] = useState(() =>
		splits.some(split => split.seq === initialSeq),
	);
	const [neighborsMounted, setNeighborsMounted] = useState(!opening);
	useEffect(() => {
		if (opening || neighborsMounted) return;
		let timeout: number | undefined;
		// The timeout runs after the frame has painted.
		const frame = requestAnimationFrame(() => {
			timeout = window.setTimeout(() => setNeighborsMounted(true));
		});
		return () => {
			cancelAnimationFrame(frame);
			window.clearTimeout(timeout);
		};
	}, [opening, neighborsMounted]);
	const mountedSeqs = useMemo(() => {
		const reach = neighborsMounted
			? LEARNING_ASSET_SPLIT_MOUNT_NEIGHBORS
			: 0;
		const mounted = windowAround(splits, centerSeq, reach);
		for (const seq of keptSeqs) mounted.add(seq);
		return mounted;
	}, [splits, centerSeq, keptSeqs, neighborsMounted]);
	const [settled, setSettled] = useState(false);
	const settledRef = useRef(false);
	const [readySeqs, setReadySeqs] = useState<ReadonlySet<number>>(
		() => new Set(),
	);
	const allReady =
		neighborsMounted && [...mountedSeqs].every(seq => readySeqs.has(seq));
	useEffect(() => {
		if (!allReady || settledRef.current) return;
		// The next frame, once they've been laid out and the landing was repeated for them.
		const frame = requestAnimationFrame(() => {
			settledRef.current = true;
			setSettled(true);
		});
		return () => cancelAnimationFrame(frame);
	}, [allReady]);
	const mountedSeqsRef = useRef(mountedSeqs);
	useLayoutEffect(() => {
		mountedSeqsRef.current = mountedSeqs;
	}, [mountedSeqs]);
	// Starts locked so the window stays on `initialSeq`: at open the viewport sits at scrollTop 0,
	// so the observer would otherwise collapse the window onto the first splits.
	const lockedRef = useRef(true);
	const [sampler] = useState(createScrollSampler);
	const settleTimeoutRef = useRef<number | null>(null);

	const isScrollingFast = useCallback(
		() => !!scroller && sampler.isFast(scroller.clientHeight),
		[scroller, sampler],
	);

	const cancelSettle = useCallback(() => {
		if (settleTimeoutRef.current === null) return;
		clearTimeout(settleTimeoutRef.current);
		settleTimeoutRef.current = null;
	}, []);

	const scheduleSettle = useCallback(() => {
		cancelSettle();
		settleTimeoutRef.current = window.setTimeout(() => {
			settleTimeoutRef.current = null;
			if (!lockedRef.current) setCenterSeq(latestPrimaryRef.current);
		}, SCROLL_SETTLE_IN_MILLISECONDS);
	}, [cancelSettle]);

	const registerSlot = useTopVisibleSlot(scroller, seq => {
		if (lockedRef.current) return;
		latestPrimaryRef.current = seq;
		setPrimarySeq(seq);
		// A pending settle recenters on the latest primary itself.
		if (settleTimeoutRef.current !== null) return;
		if (mountedSeqsRef.current.has(seq) && !isScrollingFast())
			setCenterSeq(seq);
		else scheduleSettle();
	});

	useEffect(() => {
		if (!scroller) return;
		const handleScroll = () => {
			// A jump's own pre-scroll isn't the reader flying past.
			if (lockedRef.current) return;
			sampler.push(scroller.scrollTop);
			// Keeps deferring only while still flying, so slowing down to read lets the settle fire.
			if (settleTimeoutRef.current !== null && isScrollingFast())
				scheduleSettle();
		};
		scroller.addEventListener("scroll", handleScroll, { passive: true });
		return () => scroller.removeEventListener("scroll", handleScroll);
	}, [scroller, sampler, isScrollingFast, scheduleSettle]);

	useEffect(() => cancelSettle, [cancelSettle]);

	const lockTo = useCallback(
		(seq: number) => {
			lockedRef.current = true;
			cancelSettle();
			sampler.clear();
			latestPrimaryRef.current = seq;
			setPrimarySeq(seq);
			setCenterSeq(seq);
		},
		[cancelSettle, sampler],
	);

	const unlock = useCallback(() => {
		lockedRef.current = false;
		setOpening(false);
	}, []);

	const notifySplitReady = useCallback((seq: number) => {
		if (!settledRef.current)
			setReadySeqs(previous => new Set(previous).add(seq));
		return !lockedRef.current && seq === latestPrimaryRef.current;
	}, []);

	return {
		mountedSeqs,
		primarySeq,
		registerSlot,
		lockTo,
		unlock,
		settled,
		notifySplitReady,
	};
}
