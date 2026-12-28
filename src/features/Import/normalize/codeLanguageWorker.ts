import { ModelOperations, ModelResult } from "@vscode/vscode-languagedetection";
import modelUrl from "@vscode/vscode-languagedetection/model/model.json?url";
import weightsUrl from "@vscode/vscode-languagedetection/model/group1-shard1of1.bin?url";

// The library makes a decoder for each of about 50,000 tiny strings per block, which took half its time.
const decoder = new TextDecoder();
self.TextDecoder = function () {
	return decoder;
} as unknown as typeof TextDecoder;

// By default, it reads its model through Node.
const model = new ModelOperations({
	modelJsonLoaderFunc: async () =>
		(await fetch(modelUrl)).json() as Promise<Record<string, unknown>>,
	weightsLoaderFunc: async () => (await fetch(weightsUrl)).arrayBuffer(),
});

// Only a thrown error reaches the page, and without one it would wait forever.
self.onunhandledrejection = ({ reason }: PromiseRejectionEvent) => {
	throw reason;
};

self.onmessage = async ({ data: codes }: MessageEvent<string[]>) => {
	const results: ModelResult[][] = [];
	for (const code of codes) results.push(await model.runModel(code));
	self.postMessage(results);
};
