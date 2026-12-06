import { LearningAssetPlugin } from "../types";
import RecallCheckpointsProvider from "./RecallCheckpointsProvider";
import RecallCheckpointsSplitPlugin from "./RecallCheckpointsSplitPlugin";

/** A box after each section asking the reader to write down what they remember, with the text hidden, then AI feedback pointing at the passages to extract. */
export const recallCheckpointsPlugin: LearningAssetPlugin = {
	id: "recallCheckpoints",
	Provider: RecallCheckpointsProvider,
	SplitPlugin: RecallCheckpointsSplitPlugin,
};
