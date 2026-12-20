import { LearningAssetPlugin } from "../types";
import AnchorsProvider from "./AnchorsProvider";
import AnchorsSplitPlugin from "./AnchorsSplitPlugin";

/** Follows imported in-document links (`#anchor`) to their targets, mounted or not. */
export const anchorsPlugin: LearningAssetPlugin = {
	id: "anchors",
	Provider: AnchorsProvider,
	SplitPlugin: AnchorsSplitPlugin,
};
