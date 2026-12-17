/** Where a PDF was scrolled to: the 0-based page at the viewport's anchor point (its top) and the fraction of it there, as embedpdf's viewpoint records it. */
export interface PdfViewPosition {
	pageIndex: number;
	fractionX: number;
	fractionY: number;
	/** The 0-based page being read, which can be past `pageIndex` when that one only shows at the top. */
	currentPageIndex: number;
	/** Whether the header was hidden, so what it covers once shown was being read. */
	headerHidden?: boolean;
}
