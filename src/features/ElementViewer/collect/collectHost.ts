import { SearchHighlightRegistry } from "../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { HistoryEffect } from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import { SourceEdit } from "../utils/pendingSourceEdits";

/** How an edit takes part in its editor's undo history. */
export interface EditHistory {
	/** Undone and redone with the edit. */
	effect: HistoryEffect;
	/** That of the edits this one reverses: if theirs is the next step, it's undone rather than adding a step. */
	reversed?: HistoryEffect;
}

/** Makes a source edit in a live editor, as `history` says; returns the edits highlighting again what it removed, or `null` if it changed nothing. */
export type ApplySourceEdit = (
	edit: SourceEdit,
	history?: EditHistory,
) => SourceEdit[] | null;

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
