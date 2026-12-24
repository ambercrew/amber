import { LearningAssetPlugin } from "../types";
import ViewedBlocksProvider from "./ViewedBlocksProvider";

/** Tells the AI chat what's on screen when a prompt is sent. */
export const viewedBlocksPlugin: LearningAssetPlugin = {
	id: "viewedBlocks",
	Provider: ViewedBlocksProvider,
};
