import type { ModelResult } from "@vscode/vscode-languagedetection";

/** Runs VS Code's language detection on each block of code, in a worker as a block takes it 10 to 20 ms. */
export async function detectCodeLanguages(
	codes: string[],
): Promise<ModelResult[][]> {
	const worker = new Worker(
		new URL("./codeLanguageWorker.ts", import.meta.url),
		{ type: "module" },
	);
	try {
		return await new Promise((resolve, reject) => {
			worker.onmessage = ({ data }: MessageEvent<ModelResult[][]>) =>
				resolve(data);
			worker.onerror = event =>
				reject(new Error(event.message || "Worker failed to load"));
			worker.postMessage(codes);
		});
	} finally {
		worker.terminate();
	}
}
