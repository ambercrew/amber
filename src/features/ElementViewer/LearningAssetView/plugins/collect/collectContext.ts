import { createContext, use } from "react";
import { SearchHighlightRegistry } from "../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SourceEdit } from "../../../utils/pendingSourceEdits";

/** Makes a source edit in a live split's editor; returns whether that changed it, so there's something to save. */
export type ApplySourceEdit = (edit: SourceEdit) => boolean;

/** Registers how split `seq` is edited while it's live; returns its removal. */
export type RegisterSplit = (seq: number, apply: ApplySourceEdit) => () => void;

interface CollectContextValue {
	/** The ranges of the collected pieces in the mounted splits, which the plugin's overlay paints. */
	ranges: SearchHighlightRegistry;
	registerSplit: RegisterSplit;
}

export const CollectContext = createContext<CollectContextValue | null>(null);

export function useCollect(): CollectContextValue {
	const value = use(CollectContext);
	if (!value)
		throw new Error("useCollect must be used inside CollectProvider");
	return value;
}

/** The key a split registers its pieces' ranges under. */
export const collectRangesKey = (seq: number) => `collect-${seq}`;
