import { MantineColor } from "@mantine/core";
import { usePage } from "@embedpdf/react/runtime";
import { CLOZE_COLOR, EXTRACT_COLOR } from "../../utils/highlightColors";
import {
	PageRect,
	PdfHighlightCustomData,
	toPageRect,
} from "./pdfHighlightAnnotations";
import { usePdfHighlights } from "./pdfHighlightsContext";

const ELEMENT_HIGHLIGHT_COLORS: Record<
	PdfHighlightCustomData["elementType"],
	MantineColor
> = { extract: EXTRACT_COLOR, card: CLOZE_COLOR };

/** The editor's translucent highlight tint, so overlapping highlights deepen as they do there. */
function editorHighlightColor(
	elementType: PdfHighlightCustomData["elementType"],
) {
	return `color-mix(in srgb, var(--mantine-color-${ELEMENT_HIGHLIGHT_COLORS[elementType]}-4) 45%, transparent)`;
}

/** Draws this page's extract and cloze highlights in the editor's colors; the pointer goes straight through to the text. */
export default function PdfHighlightLayer({
	draftRects,
}: {
	draftRects?: PageRect[];
}) {
	const page = usePage();
	const { highlightsByPage } = usePdfHighlights();
	const pageHighlights = highlightsByPage.get(page.pageIndex);
	if (!pageHighlights?.length && !draftRects?.length) return null;
	const segments =
		pageHighlights?.flatMap(highlight =>
			highlight.segmentRects.map((rect, index) => ({
				key: `${highlight.id}-${index}`,
				rect: toPageRect(rect),
				background: editorHighlightColor(highlight.custom.elementType),
			})),
		) ?? [];
	const draftSegments =
		draftRects?.map((rect, index) => ({
			key: `draft-${index}`,
			rect,
			background:
				"color-mix(in srgb, var(--mantine-color-blue-4) 38%, white)",
		})) ?? [];

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				pointerEvents: "none",
				// Multiplied onto the page, so the text underneath stays black.
				mixBlendMode: "multiply",
			}}>
			{[...segments, ...draftSegments].map(
				({ key, rect, background }) => {
					const topLeft = page.transform.toPixels(rect);
					const bottomRight = page.transform.toPixels({
						x: rect.x + rect.width,
						y: rect.y + rect.height,
					});
					return (
						<div
							key={key}
							data-testid="pdf-highlight-segment"
							style={{
								position: "absolute",
								left: Math.min(topLeft.x, bottomRight.x),
								top: Math.min(topLeft.y, bottomRight.y),
								width: Math.abs(bottomRight.x - topLeft.x),
								height: Math.abs(bottomRight.y - topLeft.y),
								background,
							}}
						/>
					);
				},
			)}
		</div>
	);
}
