import { CSSProperties } from "react";
import { MantineColor } from "@mantine/core";
import { usePage } from "@embedpdf/react/runtime";
import useAppSelector from "../../../../hooks/useAppSelector";
import {
	selectCollectedPieces,
	selectHoveredPieceId,
} from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import { CLOZE_COLOR, EXTRACT_COLOR } from "../../utils/highlightColors";
import { PdfHighlightCustomData, toPageRect } from "./pdfHighlightAnnotations";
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

/** A collected piece: the extract tint, lighter, with a dashed outline, solid while pointed at in the list. */
function collectedPieceStyle(hovered: boolean): CSSProperties {
	return {
		background: `color-mix(in srgb, var(--mantine-color-${EXTRACT_COLOR}-4) ${hovered ? 36 : 22}%, transparent)`,
		outline: `${hovered ? "2px solid" : "1.5px dashed"} var(--mantine-color-${EXTRACT_COLOR}-7)`,
		outlineOffset: 1,
	};
}

/** Draws this page's extract and cloze highlights in the editor's colors, and its collected pieces; the pointer goes straight through to the text. */
export default function PdfHighlightLayer() {
	const page = usePage();
	const { highlightsByPage } = usePdfHighlights();
	const pieces = useAppSelector(selectCollectedPieces);
	const hoveredPieceId = useAppSelector(selectHoveredPieceId);
	const pageHighlights = highlightsByPage.get(page.pageIndex) ?? [];
	const segments = [
		...pageHighlights.flatMap(highlight =>
			highlight.segmentRects.map((rect, index) => ({
				key: `${highlight.id}-${index}`,
				rect: toPageRect(rect),
				style: {
					background: editorHighlightColor(
						highlight.custom.elementType,
					),
				} as CSSProperties,
			})),
		),
		...pieces.flatMap(piece =>
			piece.source.kind === "pdf"
				? piece.source.regions
						.filter(({ pageIndex }) => pageIndex === page.pageIndex)
						.map(({ rect }, index) => ({
							key: `collected-${piece.id}-${index}`,
							rect,
							style: collectedPieceStyle(
								piece.id === hoveredPieceId,
							),
						}))
				: [],
		),
	];
	if (segments.length === 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				pointerEvents: "none",
				// Multiplied onto the page, so the text underneath stays black.
				mixBlendMode: "multiply",
			}}>
			{segments.map(({ key, rect, style }) => {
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
							...style,
						}}
					/>
				);
			})}
		</div>
	);
}
