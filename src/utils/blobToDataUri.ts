/** Encoded by the browser off the UI thread, so a large file doesn't freeze the window. */
export function blobToDataUri(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(new Error("The file could not be read."));
		reader.readAsDataURL(blob);
	});
}

export async function blobToBase64(blob: Blob): Promise<string> {
	// An empty file's has no comma.
	return (await blobToDataUri(blob)).split(",")[1] ?? "";
}
