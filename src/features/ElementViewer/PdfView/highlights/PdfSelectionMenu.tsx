import { useCallback, useState } from "react";
import { Anchored } from "@embedpdf/react/anchored";
import { useSelector } from "@embedpdf/react/runtime";
import { StageCapability, useStage } from "@embedpdf/react/stage";
import {
	SelectionCapability,
	SelectionToken,
	useSelectionState,
} from "@embedpdf/react/selection";
import {
	ClientPoint,
	useSelectionGesture,
} from "../../../../components/FloatingMenuBar/useSelectionGesture";
import { useIsCoarsePointer } from "../../../../hooks/useIsCoarsePointer";
import { useRecordExtractReadPoint } from "../../readPoint/readPointContext";
import { usePdfCore } from "../core/pdfCoreContext";
import PdfFloatingMenu from "./PdfFloatingMenu";
import { useMenuGoesAbove } from "./useMenuGoesAbove";
import { PdfHighlightRemoval } from "./usePdfHighlightRemoval";

// The gap between the selection and the menu.
const MENU_GAP_PX = 8;

/** Where the drag let go: the selection's end, or its start for a backward drag. */
interface PdfMenuEndpoint {
	above: boolean;
	page: { kind: "objectNumber"; objectNumber: number };
	rect: { x: number; y: number; width: number; height: number };
}

function menuEndpointOf(
	selection: SelectionCapability,
): PdfMenuEndpoint | null {
	const snapshot = selection.getSnapshot();
	const above = snapshot.direction === "backward";
	const endpoint = above ? snapshot.start : snapshot.end;
	return endpoint
		? { above, page: endpoint.page, rect: endpoint.rect }
		: null;
}

function sameEndpoint(a: PdfMenuEndpoint | null, b: PdfMenuEndpoint | null) {
	if (!a || !b) return a === b;
	return (
		a.above === b.above &&
		a.page.objectNumber === b.page.objectNumber &&
		a.rect.x === b.rect.x &&
		a.rect.y === b.rect.y &&
		a.rect.width === b.rect.width &&
		a.rect.height === b.rect.height
	);
}

interface PdfSelectionMenuProps {
	/** The element the Stage fills, to place the pointer in it. */
	container: HTMLElement | null;
	onConfirmRemoval: (removal: PdfHighlightRemoval) => void;
}

/** Floats the selection's menu where the drag let go: below its end, or above its start for a backward drag; on touch, always above. For the Stage's overlay. */
export default function PdfSelectionMenu({
	container,
	onConfirmRemoval,
}: PdfSelectionMenuProps) {
	const { learningAssetId } = usePdfCore();
	const range = useSelectionState(state =>
		state.hasSelection && !state.isSelecting ? state.range : null,
	);
	// Subscribed to the selection itself: its endpoints can land after its range does, which a read in render would miss.
	const endpoint = useSelector(SelectionToken, menuEndpointOf, sameEndpoint);
	const recordExtractReadPoint = useRecordExtractReadPoint();
	const handlePassageTaken = useCallback(
		(lastPageIndex: number) => recordExtractReadPoint(lastPageIndex + 1, 0),
		[recordExtractReadPoint],
	);

	// Here, as the menu mounts too late to see how its selection was made.
	const { getOpenDelay, getTripleClick } = useSelectionGesture();

	if (!range || !endpoint) return null;

	return (
		<PlacedSelectionMenu
			// A new selection is a new menu, so what it read from the old one can't linger.
			key={`${range.start.page.objectNumber}:${range.start.index}-${range.end.page.objectNumber}:${range.end.index}@${endpoint.rect.x},${endpoint.rect.y}`}
			learningAssetId={learningAssetId}
			endpoint={endpoint}
			container={container}
			getOpenDelay={getOpenDelay}
			getTripleClick={getTripleClick}
			onPassageTaken={handlePassageTaken}
			onConfirmRemoval={onConfirmRemoval}
		/>
	);
}

interface PlacedSelectionMenuProps extends PdfSelectionMenuProps {
	learningAssetId: string;
	endpoint: PdfMenuEndpoint;
	getOpenDelay: () => number;
	getTripleClick: () => ClientPoint | null;
	onPassageTaken: (lastPageIndex: number) => void;
}

/** The endpoint, moved along its line to a triple click's pointer, as the line it selects may end far from there. */
function underTripleClick(
	stage: StageCapability,
	{ page, rect }: PdfMenuEndpoint,
	container: HTMLElement | null,
	click: ClientPoint | null,
) {
	const box = click && container && stage.pageRectToViewport(page, rect);
	if (!box) return rect;
	const x = click.clientX - container.getBoundingClientRect().left;
	// Through the view and back, as the page may be rotated.
	const from = stage.viewportToPage(page, { x, y: box.y });
	const to = stage.viewportToPage(page, { x, y: box.y + box.height });
	if (!from || !to) return rect;
	return {
		x: Math.min(from.x, to.x),
		y: Math.min(from.y, to.y),
		width: Math.abs(to.x - from.x),
		height: Math.abs(to.y - from.y),
	};
}

function PlacedSelectionMenu({
	endpoint,
	container,
	getTripleClick,
	...menuProps
}: PlacedSelectionMenuProps) {
	const stage = useStage();
	// Read once, as the page may scroll after the click.
	const [anchor] = useState(() => ({
		page: endpoint.page,
		bounds: underTripleClick(stage, endpoint, container, getTripleClick()),
	}));
	const coarsePointer = useIsCoarsePointer();
	// Above on touch either way, as in the text view, to clear the selection handles.
	const above = useMenuGoesAbove(anchor, endpoint.above || coarsePointer);
	return (
		<Anchored
			anchor={anchor}
			placement={above ? "top" : "bottom"}
			gap={MENU_GAP_PX}>
			<PdfFloatingMenu above={above} {...menuProps} />
		</Anchored>
	);
}
