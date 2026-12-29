import {
	createCapabilityToken,
	definePlugin,
	type PageRef,
	useCapability,
} from "@embedpdf/react/runtime";
import type { PageRect } from "../highlights/pdfHighlightAnnotations";

type Corner = Pick<PageRect, "x" | "y">;

/** Where each character of a page is, numbered as the selection's ranges are. */
export interface PdfTextLayout {
	readonly charCount: number;
	/** Two opposite corners of the character, `null` for one that isn't drawn, such as a line's end. */
	readonly charQuad: (
		index: number,
	) => { upperLeft: Corner; lowerRight: Corner } | null;
}

export interface PdfTextLayouts {
	read: (page: PageRef) => Promise<PdfTextLayout>;
}

const PdfTextLayoutToken = createCapabilityToken<PdfTextLayouts>(
	"amber-text-layout",
	{ promises: { read: true } },
);

/** Gives where a page's characters are, which the selection plugin keeps to itself. */
export const pdfTextLayoutPlugin = () =>
	definePlugin({
		id: "amber-text-layout",
		token: PdfTextLayoutToken,
		scope: "document",
		create: ctx => ({
			api: {
				read: async page => ctx.doc.page(page).text.layout(),
			},
		}),
	});

export function usePdfTextLayouts(): PdfTextLayouts {
	return useCapability(PdfTextLayoutToken);
}
