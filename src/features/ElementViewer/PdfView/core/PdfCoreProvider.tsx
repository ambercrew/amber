import {
	PropsWithChildren,
	useCallback,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react";
import { useLinkEvent } from "@embedpdf/react/link";
import {
	StageCapability,
	useStage,
	useStageState,
} from "@embedpdf/react/stage";
import { ReadingPosition } from "../../../../types/elements/readingPosition";
import useAppSelector from "../../../../hooks/useAppSelector";
import { selectIsHeaderPinned } from "../../../../stores/app/appSelectors";
import { PdfViewPosition } from "../../../../types/elements/pdfViewPosition";
import {
	PdfArrivalContext,
	PdfCoreContext,
	PdfScrollPaceContext,
} from "./pdfCoreContext";
import { usePdfNavigator } from "./usePdfNavigator";
import { useStageHost } from "./stageScroll";
import { usePdfScrollPaceTracker } from "./usePdfScrollPaceTracker";
import { usePdfZoomPersistence } from "./usePdfZoomPersistence";

interface PdfCoreProviderProps extends PropsWithChildren {
	learningAssetId: string;
	documentId: string;
	initialReadPoint: ReadingPosition;
	/** Spot to open at in place of the read point, e.g. revisiting a study session's element. */
	initialViewPosition?: PdfViewPosition;
	/** Called on unmount with where the reader last was; the camera is only tracked while it's set. */
	onLeave?: (position: PdfViewPosition | null) => void;
}

/** Whether the Stage has measured its viewport and placed the pages, so a jump lands where it should. */
function isLayoutReady(stage: StageCapability) {
	return stage.getViewportSize().height > 0 && stage.getPageBox(0) !== null;
}

export default function PdfCoreProvider({
	learningAssetId,
	documentId,
	initialReadPoint,
	initialViewPosition,
	onLeave,
	children,
}: PdfCoreProviderProps) {
	const stage = useStage();
	const { goToPage, announceJump, arrival } = usePdfNavigator(stage);
	// Following a link inside the PDF is a jump too.
	useLinkEvent(
		link => link.onActivated,
		({ activation }) => {
			if (activation.status === "revealed") announceJump();
		},
	);
	const pageCount = useStageState(state => state.pageCount);

	// The zoom applies before the layout counts as ready, so a restoring jump made after it lands at the right scale.
	const { restoreZoom } = usePdfZoomPersistence(stage, learningAssetId);
	// The Viewer remounts per document, so this only turns true once.
	const [layoutReady, setLayoutReady] = useState(false);
	const handleInitialLayout = useEffectEvent(() => {
		restoreZoom();
		setLayoutReady(true);
	});
	useEffect(() => {
		let handled = false;
		const check = () => {
			if (handled || !isLayoutReady(stage)) return;
			handled = true;
			handleInitialLayout();
		};
		const unsubscribeViewport = stage.onViewportChanged(check);
		const unsubscribeCamera = stage.onCameraChanged(check);
		check();
		return () => {
			unsubscribeViewport();
			unsubscribeCamera();
		};
	}, [stage]);

	// Read as the camera moves, as the Stage may already be gone by unmount.
	const lastPositionRef = useRef(initialViewPosition ?? null);
	// Until the reader moves, the position keeps the header state it was left with.
	const movedRef = useRef(false);
	const tracking = onLeave !== undefined && layoutReady;
	useEffect(() => {
		if (!tracking) return;
		const record = () => {
			const { pageIndex, fractionX, fractionY } =
				stage.getViewpoint().anchor;
			lastPositionRef.current = {
				pageIndex,
				fractionX,
				fractionY,
				currentPageIndex: stage.getCurrentPageIndex(),
			};
			movedRef.current = true;
		};
		const unsubscribeCamera = stage.onCameraChanged(record);
		// The Stage updates its current page after the camera.
		const unsubscribePage = stage.onPageChanged(record);
		return () => {
			unsubscribeCamera();
			unsubscribePage();
		};
	}, [tracking, stage]);
	// A ref, as the header's state is reset while the view unmounts.
	const headerShown = useAppSelector(selectIsHeaderPinned);
	const headerShownRef = useRef(headerShown);
	useEffect(() => {
		headerShownRef.current = headerShown;
	}, [headerShown]);
	const onLeaveRef = useRef(onLeave);
	useEffect(() => {
		onLeaveRef.current = onLeave;
	}, [onLeave]);
	useEffect(
		() => () => {
			const position = lastPositionRef.current;
			onLeaveRef.current?.(
				position && movedRef.current
					? { ...position, headerHidden: !headerShownRef.current }
					: position,
			);
		},
		[],
	);

	const getCurrentPage = useCallback(
		() => stage.getCurrentPageIndex() + 1,
		[stage],
	);
	const menuPageRef = useRef<number | null>(null);
	const getMenuPage = useCallback(() => menuPageRef.current, []);
	const setMenuPage = useCallback((pageNumber: number | null) => {
		menuPageRef.current = pageNumber;
	}, []);

	const value = useMemo(
		() => ({
			learningAssetId,
			documentId,
			initialReadPoint,
			initialViewPosition,
			pageCount,
			layoutReady,
			goToPage,
			announceJump,
			getCurrentPage,
			getMenuPage,
			setMenuPage,
		}),
		[
			learningAssetId,
			documentId,
			initialReadPoint,
			initialViewPosition,
			pageCount,
			layoutReady,
			goToPage,
			announceJump,
			getCurrentPage,
			getMenuPage,
			setMenuPage,
		],
	);
	const arrivalValue = useMemo(() => ({ arrival }), [arrival]);
	const { flying } = usePdfScrollPaceTracker(useStageHost());
	const scrollPace = useMemo(() => ({ flying }), [flying]);

	return (
		<PdfCoreContext value={value}>
			<PdfArrivalContext value={arrivalValue}>
				<PdfScrollPaceContext value={scrollPace}>
					{children}
				</PdfScrollPaceContext>
			</PdfArrivalContext>
		</PdfCoreContext>
	);
}
