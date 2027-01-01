import { extractEpub as invokeExtractEpub } from "../../../api/import/api/importApi";
import { blobToBase64 } from "../../../utils/blobToDataUri";

export interface EpubExtraction {
	title: string | null;
	authors: string | null;
	publicationDate: string | null;
	html: string;
	chapterCount: number;
}

export async function extractEpub(bytes: ArrayBuffer): Promise<EpubExtraction> {
	const bytesBase64 = await blobToBase64(new Blob([bytes]));
	return invokeExtractEpub(bytesBase64);
}
