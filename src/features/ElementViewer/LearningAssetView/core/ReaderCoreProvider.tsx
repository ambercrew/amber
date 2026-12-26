import {
	PropsWithChildren,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useMergedRef } from "@mantine/hooks";
import { HighlightCreatedPayload } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { LearningAssetSplitMetaDto } from "../../../../types/elements/learningAssetSplitMetaDto";
import { ReadingPosition } from "../../../../types/elements/readingPosition";
import { useMainScrollElement } from "../../../../components/AppLayout/appLayoutContext";
import useAppSelector from "../../../../hooks/useAppSelector";
import { selectIsHeaderPinned } from "../../../../stores/app/appSelectors";
import { useSplitHeights } from "./heights/useSplitHeights";
import { useContentWidth } from "./useContentWidth";
import { useSplitMountWindow } from "./useSplitMountWindow";
import {
	OnSplitSaved,
	ReaderCore,
	ReaderCoreContext,
} from "./readerCoreContext";
import { SplitStackContext, SplitStackWiring } from "./splitStackContext";
import { useKeyedRefCallbacks } from "./useKeyedRefCallbacks";
import { useReadingAnchors } from "./useReadingAnchors";
import { useSplitNavigator } from "./useSplitNavigator";
import { useViewportChange } from "./useViewportChange";
import { viewportTop } from "./viewportTop";
import { landOnViewPosition } from "./viewPosition";
import { ViewPosition } from "../../../../types/elements/viewPosition";

function setOrDelete<K, V>(map: Map<K, V>, key: K, value: V | null) {
	if (value) map.set(key, value);
	else map.delete(key);
}

interface ReaderCoreProviderProps extends PropsWithChildren {
	learningAssetId: string;
	splits: LearningAssetSplitMetaDto[];
	/** Read point restored on open. */
	initialReadPoint: ReadingPosition;
	/** Scroll position to open at in place of the read point, e.g. returning to a study session's element. */
	initialViewPosition?: ViewPosition;
	/** Called on unmount with where the reader last was (`null` if they never got past the opening jump); scrolling is only measured while it's set. */
	onLeave?: (position: ViewPosition | null) => void;
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
}

/**
 * Owns the virtualized split stack — mount window, heights, content roots,
 * navigation and reading anchors — and shares it with plugins via `useReaderCore`.
 */
export default function ReaderCoreProvider({
	learningAssetId,
	splits,
	initialReadPoint,
	initialViewPosition,
	onLeave,
	children,
	onHighlightCreated,
}: ReaderCoreProviderProps) {
	// Only this opening's first landing uses it.
	const [initialLand] = useState(
		() => initialViewPosition && landOnViewPosition(initialViewPosition),
	);
	const initialSeq = initialViewPosition?.split ?? initialReadPoint.split;
	const [contentWidth, contentWidthRef] = useContentWidth();
	const scrollElement = useMainScrollElement();
	const [keptByOwner, setKeptByOwner] = useState<
		ReadonlyMap<string, readonly number[]>
	>(() => new Map());
	const keepMounted = useCallback(
		(owner: string, seqs: readonly number[]) =>
			setKeptByOwner(previous => {
				const current = previous.get(owner) ?? [];
				if (
					current.length === seqs.length &&
					current.every((seq, index) => seq === seqs[index])
				)
					return previous;
				const next = new Map(previous);
				if (seqs.length > 0) next.set(owner, seqs);
				else next.delete(owner);
				return next;
			}),
		[],
	);
	const keptSeqs = useMemo(
		() => [...new Set([...keptByOwner.values()].flat())],
		[keptByOwner],
	);
	const {
		mountedSeqs,
		primarySeq,
		registerSlot,
		lockTo,
		unlock,
		settled,
		notifySplitReady: notifyWindowSplitReady,
	} = useSplitMountWindow({ splits, initialSeq, keptSeqs });
	const { getHeight, observeSplit } = useSplitHeights(
		learningAssetId,
		contentWidth,
	);

	// Keyed by seq, so position math reads block geometry through Lexical rather than querying the DOM.
	const contentRootsRef = useRef<Map<number, HTMLElement>>(new Map());
	const getContentRoot = useCallback(
		(seq: number) => contentRootsRef.current.get(seq),
		[],
	);
	const contentRootRef = useKeyedRefCallbacks(
		useCallback(
			(seq: number) => (element: HTMLElement | null) =>
				setOrDelete(contentRootsRef.current, seq, element),
			[],
		),
	);
	const splitBoxesRef = useRef<Map<number, HTMLElement>>(new Map());
	const getSplitBox = useCallback(
		(seq: number) => splitBoxesRef.current.get(seq),
		[],
	);
	const splitBoxRef = useKeyedRefCallbacks(
		useCallback(
			(seq: number) => (element: HTMLElement | null) =>
				setOrDelete(splitBoxesRef.current, seq, element),
			[],
		),
	);
	const slotRef = useKeyedRefCallbacks(registerSlot);

	const { restoredRef, opened, navigate, notifySplitReady, holdLandingRef } =
		useSplitNavigator({
			splits,
			initial: initialViewPosition ?? initialReadPoint,
			initialLand,
			getContentRoot,
			getHeight,
			lockTo,
			unlock,
		});
	const containerRef = useMergedRef(contentWidthRef, holdLandingRef);
	const { onViewportChange, notifyViewportChange } =
		useViewportChange(scrollElement);
	const headerShown = useAppSelector(selectIsHeaderPinned);
	const headerShownRef = useRef(headerShown);
	const getViewportTop = useCallback(
		() => viewportTop(scrollElement, headerShownRef.current),
		[scrollElement],
	);
	useEffect(() => {
		if (headerShownRef.current === headerShown) return;
		headerShownRef.current = headerShown;
		// The header slides after the scroll that moved it was measured.
		notifyViewportChange();
	}, [headerShown, notifyViewportChange]);
	const notifyContentReady = useCallback(
		(seq: number) => {
			// Before the navigator, whose landing unlocks the window: opening isn't the reader scrolling.
			const atTop = notifyWindowSplitReady(seq);
			notifySplitReady(seq);
			// The top split mounting after a fast scroll settles is first measurable now.
			if (atTop) notifyViewportChange();
		},
		[notifySplitReady, notifyWindowSplitReady, notifyViewportChange],
	);
	const savedListenersRef = useRef(new Set<Parameters<OnSplitSaved>[0]>());
	const onSplitSaved = useCallback<OnSplitSaved>(listener => {
		savedListenersRef.current.add(listener);
		return () => {
			savedListenersRef.current.delete(listener);
		};
	}, []);
	const notifySplitSaved = useCallback((seq: number, content: string) => {
		savedListenersRef.current.forEach(listener => listener(seq, content));
	}, []);
	const failedSeqsRef = useRef(new Set<number>());
	const notifySplitLoadFailed = useCallback((seq: number) => {
		failedSeqsRef.current.add(seq);
	}, []);
	const hasSplitFailedToLoad = useCallback(
		(seq: number) => failedSeqsRef.current.has(seq),
		[],
	);
	const [textBlurrers, setTextBlurrers] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const blurText = useCallback(
		(owner: string, blurred: boolean) =>
			setTextBlurrers(previous => {
				if (previous.has(owner) === blurred) return previous;
				const next = new Set(previous);
				if (blurred) next.add(owner);
				else next.delete(owner);
				return next;
			}),
		[],
	);
	const textBlurred = textBlurrers.size > 0;
	const anchors = useReadingAnchors({
		splits,
		primarySeq,
		getContentRoot,
		scrollElement,
		getViewportTop,
	});
	const getViewPosition = useCallback((): ViewPosition | null => {
		const position = anchors.topVisible();
		return (
			position && { ...position, headerHidden: !headerShownRef.current }
		);
	}, [anchors]);
	// Measured as the reader scrolls, as the DOM may already be gone by unmount.
	const lastPositionRef = useRef(initialViewPosition ?? null);
	const tracking = onLeave !== undefined;
	useEffect(() => {
		if (!tracking) return;
		return onViewportChange(() => {
			if (!restoredRef.current) return;
			const position = getViewPosition();
			if (position) lastPositionRef.current = position;
		});
	}, [tracking, onViewportChange, restoredRef, getViewPosition]);
	const onLeaveRef = useRef(onLeave);
	useEffect(() => {
		onLeaveRef.current = onLeave;
	}, [onLeave]);
	useEffect(() => () => onLeaveRef.current?.(lastPositionRef.current), []);

	const core = useMemo<ReaderCore>(
		() => ({
			learningAssetId,
			splits,
			initialReadPoint,
			scrollElement,
			primarySeq,
			mountedSeqs,
			getHeight,
			getContentRoot,
			getSplitBox,
			navigate,
			restoredRef,
			opened,
			settled,
			getViewportTop,
			anchors,
			getViewPosition,
			onViewportChange,
			onSplitSaved,
			hasSplitFailedToLoad,
			textBlurred,
			blurText,
			keepMounted,
		}),
		[
			learningAssetId,
			splits,
			initialReadPoint,
			scrollElement,
			primarySeq,
			mountedSeqs,
			getHeight,
			getContentRoot,
			getSplitBox,
			navigate,
			restoredRef,
			opened,
			settled,
			getViewportTop,
			anchors,
			getViewPosition,
			onViewportChange,
			onSplitSaved,
			hasSplitFailedToLoad,
			textBlurred,
			blurText,
			keepMounted,
		],
	);
	const wiring = useMemo<SplitStackWiring>(
		() => ({
			contentWidth,
			containerRef,
			slotRef,
			observeSplit,
			contentRootRef,
			splitBoxRef,
			notifyContentReady,
			notifySplitSaved,
			notifySplitLoadFailed,
			onHighlightCreated,
		}),
		[
			contentWidth,
			containerRef,
			slotRef,
			observeSplit,
			contentRootRef,
			splitBoxRef,
			notifyContentReady,
			notifySplitSaved,
			notifySplitLoadFailed,
			onHighlightCreated,
		],
	);

	return (
		<ReaderCoreContext value={core}>
			<SplitStackContext value={wiring}>{children}</SplitStackContext>
		</ReaderCoreContext>
	);
}
