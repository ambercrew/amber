import { createContext } from "react";
import type { LexicalEditor } from "lexical";

export interface AnchorNavigator {
	/** Follows an in-document link clicked in `editor`; `false` when `editor` isn't one it covers. */
	goToAnchor: (anchor: string, editor: LexicalEditor) => boolean;
}

/** Optional: a view whose targets can lie outside the clicked editor (a learning asset's splits) provides it. */
export const AnchorNavigatorContext = createContext<AnchorNavigator | null>(
	null,
);
