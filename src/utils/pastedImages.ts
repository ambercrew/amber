import { readImage } from "@tauri-apps/plugin-clipboard-manager";

/** The images among what's pasted. */
export function getPastedImageFiles(items: DataTransferItemList): File[] {
	const files: File[] = [];
	for (const item of items) {
		if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
		const file = item.getAsFile();
		if (file) files.push(file);
	}
	return files;
}

/** Whether what's pasted carries actual text, which the default paste handler takes. */
export function hasTextItem(items: DataTransferItemList): boolean {
	for (const item of items) {
		if (
			item.kind === "string" &&
			(item.type === "text/plain" || item.type === "text/html")
		) {
			return true;
		}
	}
	return false;
}

/**
 * Whether what's pasted is text copied from a document, which Word and Excel add a picture of. An image copied from
 * a page has no plain text, and an image file only its name.
 */
export function isFormattedText(items: DataTransferItemList): boolean {
	const types = new Set(
		Array.from(items)
			.filter(({ kind }) => kind === "string")
			.map(({ type }) => type),
	);
	return types.has("text/plain") && types.has("text/html");
}

/**
 * The clipboard's image as a `data:` URI, or `null` without one, read natively: some webviews (WebKitGTK on
 * Linux) expose a pasted image only as a "text/uri-list" string.
 */
export async function readClipboardImage(): Promise<string | null> {
	try {
		const image = await readImage();
		const [rgba, { width, height }] = await Promise.all([
			image.rgba(),
			image.size(),
		]);
		return rgbaToPngDataUrl(rgba, width, height);
	} catch {
		return null;
	}
}

function rgbaToPngDataUrl(
	rgba: Uint8Array,
	width: number,
	height: number,
): string {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D context unavailable");
	ctx.putImageData(
		new ImageData(new Uint8ClampedArray(rgba), width, height),
		0,
		0,
	);
	return canvas.toDataURL("image/png");
}
