import { useState } from "react";
import { LinkLayer } from "@embedpdf/react/link";
import { RenderLayer, SnapshotLayer } from "@embedpdf/react/render";
import { SearchLayer } from "@embedpdf/react/search";
import { SelectionLayer } from "@embedpdf/react/selection";
import type { PageRect } from "../highlights/pdfHighlightAnnotations";
import PdfHighlightLayer from "../highlights/PdfHighlightLayer";
import PdfPageMarks from "../marks/PdfPageMarks";
import { usePdfScrollPace } from "./pdfCoreContext";

interface PdfPageProps {
	pageIndex: number;
	draftRects?: PageRect[];
}

/** One PDF page's layers, inside the Stage: the picture, links, our highlights, the text selection, search matches and marks. */
export default function PdfPage({ pageIndex, draftRects }: PdfPageProps) {
	// A page only flown past stays blank, sparing its render and text layers; once live it stays live.
	const { flying } = usePdfScrollPace();
	const [live, setLive] = useState(!flying);
	if (!live && !flying) setLive(true);
	if (!live) return null;

	return (
		<>
			<RenderLayer />
			<LinkLayer />
			<PdfHighlightLayer draftRects={draftRects} />
			<SelectionLayer />
			<SearchLayer />
			<PdfPageMarks pageNumber={pageIndex + 1} />
			<SnapshotLayer />
		</>
	);
}
