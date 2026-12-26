import { anchorsPlugin } from "./anchors";
import { collectPlugin } from "./collect";
import { marksPlugin } from "./marks";
import { readPointPlugin } from "./readPoint";
import { recallCheckpointsPlugin } from "./recallCheckpoints";
import { searchPlugin } from "./search";
import { sourceRevealPlugin } from "./sourceReveal";
import { tableOfContentsPlugin } from "./tableOfContents";
import { LearningAssetPlugin } from "./types";
import { viewedBlocksPlugin } from "./viewedBlocks";

/** Every learning asset plugin, in nesting order: a plugin may read the contexts of those before it. */
export const learningAssetPlugins: LearningAssetPlugin[] = [
	readPointPlugin,
	marksPlugin,
	searchPlugin,
	tableOfContentsPlugin,
	sourceRevealPlugin,
	anchorsPlugin,
	recallCheckpointsPlugin,
	collectPlugin,
	viewedBlocksPlugin,
];
