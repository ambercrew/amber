import { useCallback, useState } from "react";
import { StageCapability } from "@embedpdf/react/stage";
import { SPOT_LANDING_FRACTION } from "../../../../config/layout";
import { PdfViewPosition } from "../../../../types/elements/pdfViewPosition";

export interface GoToPageOptions {
	/** Lands where this area of the page starts, at the current zoom, instead of the page's top. */
	rect?: { x: number; y: number; width: number; height: number };
	behavior?: "smooth" | "instant";
	/** Lands on this spot of the page at the current zoom, instead of the page's top. */
	position?: PdfViewPosition;
}

/** Jumps to a 1-based page. */
export type GoToPage = (pageNumber: number, options?: GoToPageOptions) => void;

interface ReturnValue {
	goToPage: GoToPage;
	/** Hides the header for a jump made some other way, such as to a search match. */
	announceJump: () => void;
	/** Bumped by each jump, so the header hides as it does when the text view jumps. */
	hideRequests: number;
}

/** The single way to jump in a PDF: moves to the page and hides the header. */
export function usePdfNavigator(stage: StageCapability): ReturnValue {
	const [hideRequests, setHideRequests] = useState(0);
	const announceJump = useCallback(
		() => setHideRequests(count => count + 1),
		[],
	);

	const goToPage = useCallback<GoToPage>(
		(pageNumber, { behavior = "smooth", position, rect } = {}) => {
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
			const viewpoint = position && {
				anchor: position,
				zoom: stage.getViewpoint().zoom,
			};
			stage.goToPage(
				pageNumber - 1,
				viewpoint ? { behavior, viewpoint } : { behavior },
			);
			announceJump();
		},
		[stage, announceJump],
	);

	return { goToPage, announceJump, hideRequests };
}
