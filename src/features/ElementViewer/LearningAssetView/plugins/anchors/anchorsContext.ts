import { createContext, use } from "react";
import type { LexicalEditor } from "lexical";

interface AnchorsContextValue {
	/** Lists a mounted split's editor, searched before the stored splits; returns its removal. */
	registerSplit: (seq: number, editor: LexicalEditor) => () => void;
}

export const AnchorsContext = createContext<AnchorsContextValue | null>(null);

export function useAnchorsContext(): AnchorsContextValue {
	const value = use(AnchorsContext);
	if (!value)
		throw new Error(
			"useAnchorsContext must be used inside AnchorsProvider",
		);
	return value;
}
