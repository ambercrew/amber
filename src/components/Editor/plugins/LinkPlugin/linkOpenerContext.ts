import type { LexicalEditor } from "lexical";
import { createContext, use } from "react";

export interface LinkOpenerContextValue {
	/**
	 * Confirms the URL with the user, then opens it in their default browser; an in-document link
	 * (`#anchor`) goes to its target in `editor` or, from a learning asset's split, in any of its splits.
	 */
	openLink: (url: string, editor: LexicalEditor) => void;
}

export const LinkOpenerContext = createContext<LinkOpenerContextValue | null>(
	null,
);

export function useLinkOpener() {
	const context = use(LinkOpenerContext);
	if (!context) {
		throw new Error(
			"useLinkOpener must be used inside a LinkOpenerProvider",
		);
	}
	return context;
}
