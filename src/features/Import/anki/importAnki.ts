import { importAnki as importAnkiPackage } from "../../../api/import/api/importApi";
import { ElementId } from "../../../types/elements/elementId";
import { blobToBase64 } from "../../../utils/blobToDataUri";
import { ImportContext } from "../utils/importContext";

/** Recreates the package's decks as folders of cards; resolves to the first top-level deck's folder, given the import's tags. */
export async function importAnki(
	bytes: ArrayBuffer,
	ctx: ImportContext,
	bibliographicalSourceId: string,
): Promise<ElementId | null> {
	return importAnkiPackage({
		bytesBase64: await blobToBase64(new Blob([bytes])),
		parent: ctx.parent,
		bibliographicalSourceId,
		tags: ctx.tags,
	});
}
