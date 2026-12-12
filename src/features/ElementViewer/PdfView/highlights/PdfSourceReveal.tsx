import { Button, Menu } from "@mantine/core";
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { readSpotNavigationState } from "../../../../types/elements/spotNavigationState";
import { usePdfCore } from "../core/pdfCoreContext";
import type { GoToPage } from "../core/usePdfNavigator";
import { PdfHighlightAnnotation, toPageRect } from "./pdfHighlightAnnotations";
import { usePdfHighlights } from "./pdfHighlightsContext";

/** Older stored highlights may lack `rect`; those open at their page's top. */
function highlightRect(highlight: PdfHighlightAnnotation) {
	const { rect } = highlight as Partial<PdfHighlightAnnotation>;
	return rect && toPageRect(rect);
}

/** In reading order: by page, then from the top of the page. */
function byPosition(a: PdfHighlightAnnotation, b: PdfHighlightAnnotation) {
	return (
		a.pageIndex - b.pageIndex ||
		(highlightRect(a)?.y ?? 0) - (highlightRect(b)?.y ?? 0)
	);
}

function goToHighlight(goToPage: GoToPage, highlight: PdfHighlightAnnotation) {
	const rect = highlightRect(highlight);
	goToPage(highlight.pageIndex + 1, rect && { rect });
}

/** Jumps to the page of the highlight an opening asks for, once it has loaded and the layout is ready. */
export default function PdfSourceReveal() {
	const { layoutReady, goToPage } = usePdfCore();
	const { highlights } = usePdfHighlights();
	const location = useLocation();
	const { revealHighlightOf } = readSpotNavigationState(location.state);
	const revealedKeyRef = useRef<string | null>(null);

	const matches = highlights
		.filter(({ custom }) => custom.elementId === revealHighlightOf)
		.sort(byPosition);

	useEffect(() => {
		if (!revealHighlightOf || !layoutReady) return;
		if (revealedKeyRef.current === location.key) return;
		// Waits while none matches, as the saved highlights may still be loading.
		if (matches.length === 0) return;
		// A frame later, so the read point restore on the same layout (a parent's effect, run after this) doesn't override it.
		const first = matches[0];
		const frame = requestAnimationFrame(() => {
			revealedKeyRef.current = location.key;
			goToHighlight(goToPage, first);
		});
		return () => cancelAnimationFrame(frame);
	}, [goToPage, matches, layoutReady, location.key, revealHighlightOf]);

	if (!layoutReady || matches.length < 2) return null;
	return (
		<Menu withinPortal>
			<Menu.Target>
				<Button variant="subtle" size="compact-xs">
					Source regions ({matches.length})
				</Button>
			</Menu.Target>
			<Menu.Dropdown>
				{matches.map((highlight, index) => (
					<Menu.Item
						key={highlight.id}
						onClick={() => goToHighlight(goToPage, highlight)}>
						{index + 1}. Page {highlight.pageIndex + 1}
					</Menu.Item>
				))}
			</Menu.Dropdown>
		</Menu>
	);
}
