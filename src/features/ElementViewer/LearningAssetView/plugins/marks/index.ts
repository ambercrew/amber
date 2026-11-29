import MarksMenuRow from "../../../marks/MarksMenuRow";
import { LearningAssetPlugin } from "../types";
import MarksGutter from "./MarksGutter";
import MarksProvider from "./MarksProvider";
import MarksScrollbarOverlay from "./MarksScrollbarOverlay";

/** Up to three marks to set and jump back to. Also draws the read point beside them, so it must come after `readPointPlugin`. */
export const marksPlugin: LearningAssetPlugin = {
	id: "marks",
	Provider: MarksProvider,
	SplitPlugin: MarksGutter,
	ContextMenuItems: MarksMenuRow,
	// Last, as in the PDF view: its labelled block of buttons would split the menu's plain rows.
	contextMenuOrder: 1,
	Overlay: MarksScrollbarOverlay,
};
