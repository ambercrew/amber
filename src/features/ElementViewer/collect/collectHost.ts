import { SearchHighlightRegistry } from "../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SourceEdit } from "../utils/pendingSourceEdits";

/** Makes a source edit in a live editor; returns whether that changed it, so there's something to save. */
export type ApplySourceEdit = (edit: SourceEdit) => boolean;

/** Registers how the editor of split `seq` is edited while it's live; returns its removal. */
export type RegisterEditor = (
	seq: number,
	apply: ApplySourceEdit,
) => () => void;

/** What a view gives each of its editors' `CollectPlugin`. */
export interface CollectHost {
	/** The collected pieces' ranges in the live editors, which the view's overlay paints. */
	ranges: SearchHighlightRegistry;
	registerEditor: RegisterEditor;
}
