import {
	extractPdf as invokeExtractPdf,
	getPdfPageCount as invokeGetPdfPageCount,
} from "../../../api/import/api/importApi";
import { blobToBase64 } from "../../../utils/blobToDataUri";

export interface PdfExtraction {
	title: string | null;
	authors: string | null;
	publicationDate: string | null;
	html: string;
	pageCount: number;
}

export interface PdfProgress {
	done: number;
	total: number;
}

export async function extractPdf(
	bytes: ArrayBuffer,
	onProgress?: (progress: PdfProgress) => void,
): Promise<PdfExtraction> {
	const bytesBase64 = await blobToBase64(new Blob([bytes]));
	return invokeExtractPdf(bytesBase64, onProgress);
}

export async function getPdfPageCount(bytes: ArrayBuffer): Promise<number> {
	const bytesBase64 = await blobToBase64(new Blob([bytes]));
	return invokeGetPdfPageCount(bytesBase64);
}
