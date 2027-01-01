import { resolveImageSrc } from "./assetUrl";
import { blobToDataUri } from "./blobToDataUri";

export const SVG_MIME = "image/svg+xml";

/** The PNG's longest side, in pixels. A drawing stays sharp at any size, and small text in it has to be readable. */
const LONGEST_SIDE = 1600;

/** An SVG image's `src` drawn as a PNG `data:` URI; another image's `src` as it is. */
export async function svgToPng(src: string): Promise<string> {
	const response = await fetch(resolveImageSrc(src));
	if (!response.headers.get("content-type")?.startsWith(SVG_MIME)) return src;

	const image = new Image();
	// Embedded, as a drawing with HTML in it, loaded from a URL, can't be read back from the canvas.
	image.src = await blobToDataUri(await response.blob());
	try {
		await image.decode();
		return drawAsPng(image);
	} catch {
		throw new Error("This SVG picture can't be read.");
	}
}

function drawAsPng(image: HTMLImageElement): string {
	const { naturalWidth, naturalHeight } = image;
	const scale = LONGEST_SIDE / Math.max(naturalWidth, naturalHeight);
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(naturalWidth * scale));
	canvas.height = Math.max(1, Math.round(naturalHeight * scale));
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Canvas 2D context unavailable");
	// Dark lines on a transparent background would be lost where that's taken as black.
	context.fillStyle = "white";
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	return canvas.toDataURL("image/png");
}
