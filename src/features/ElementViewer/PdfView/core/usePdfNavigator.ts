import { useCallback, useState } from "react";
import { StageCapability } from "@embedpdf/react/stage";
import { SPOT_LANDING_FRACTION } from "../../../../config/layout";
import { useMainScrollElement } from "../../../../components/AppLayout/appLayoutContext";
import { PdfViewPosition } from "../../../../types/elements/pdfViewPosition";
import { headerCoverInPx } from "../../utils/headerSpace";

export interface GoToPageOptions {
	/** Lands where this area of the page starts, at the current zoom, instead of the page's top. */
	rect?: { x: number; y: number; width: number; height: number };
	behavior?: "smooth" | "instant";
	/** Lands on this spot at the current zoom, instead of the page's top; the page jumped to still becomes the current one. */
	position?: PdfViewPosition;
	/** The jump the PDF opens with, which keeps the header shown and lands below it. */
	opening?: boolean;
}

/** A jump just made, and whether the header stays shown after it. */
export interface PdfArrival {
	headerShown: boolean;
}

/** Jumps to a 1-based page. */
export type GoToPage = (pageNumber: number, options?: GoToPageOptions) => void;

interface ReturnValue {
	goToPage: GoToPage;
	/** Hides the header for a jump made some other way, such as to a search match. */
	announceJump: () => void;
	/** The latest jump, a new object each time, so the header hides or shows as it does when the text view jumps. */
	arrival: PdfArrival | null;
}

const PAGE_TOP = { fractionX: 0, fractionY: 0 };

/** The page's height on screen at the current zoom; the opening jump waits for the layout, so it's placed. */
function pageHeightInPx(stage: StageCapability, pageIndex: number) {
	return (stage.getPageBox(pageIndex)?.height ?? 1) * stage.getZoomLevel();
}

/** The single way to jump in a PDF: moves to the page and hides the header, unless it's the opening jump. */
export function usePdfNavigator(stage: StageCapability): ReturnValue {
	const mainScrollElement = useMainScrollElement();
	const [arrival, setArrival] = useState<PdfArrival | null>(null);
	const announceJump = useCallback(
		() => setArrival({ headerShown: false }),
		[],
	);

	const goToPage = useCallback<GoToPage>(
		(
			pageNumber,
			{ behavior = "smooth", position, rect, opening = false } = {},
		) => {
			// Keeps the zoom as it is, which the view persists on its own.
			if (rect) {
				stage.reveal(pageNumber - 1, {
					// Only its top edge is placed, so an area taller than the view still shows its start.
					rect: { ...rect, height: 0 },
					// Else it moves the least it can, leaving the area at the view's edge.
					align: { y: SPOT_LANDING_FRACTION },
					behavior,
					zoom: "keep",
				});
				announceJump();
				return;
			}
			const pageIndex = pageNumber - 1;
			// A position left with the header shown already sat clear of it.
			const cover =
				opening &&
				mainScrollElement &&
				(!position || position.headerHidden)
					? headerCoverInPx(mainScrollElement)
					: 0;
			const anchorPageIndex = position?.pageIndex ?? pageIndex;
			const coveredFraction =
				cover > 0 ? cover / pageHeightInPx(stage, anchorPageIndex) : 0;
			const { fractionX, fractionY } = position ?? PAGE_TOP;
			// Moves the anchor, not the camera afterwards: that would recompute the current page, so the read point.
			const viewpoint = (position !== undefined || cover > 0) && {
				anchor: {
					pageIndex: anchorPageIndex,
					fractionX,
					fractionY: fractionY - coveredFraction,
				},
				zoom: stage.getViewpoint().zoom,
			};
			stage.goToPage(
				pageIndex,
				viewpoint ? { behavior, viewpoint } : { behavior },
			);
			setArrival({ headerShown: opening });
		},
		[stage, announceJump, mainScrollElement],
	);

	return { goToPage, announceJump, arrival };
}
