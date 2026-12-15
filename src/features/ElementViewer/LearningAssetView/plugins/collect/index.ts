import { LearningAssetPlugin } from "../types";
import CollectOverlay from "./CollectOverlay";
import CollectProvider from "./CollectProvider";
import CollectSplitPlugin from "./CollectSplitPlugin";

/** Collect: selections gathered into one extract, drawn over the text until it's made. */
export const collectPlugin: LearningAssetPlugin = {
	id: "collect",
	Provider: CollectProvider,
	SplitPlugin: CollectSplitPlugin,
	Overlay: CollectOverlay,
};
