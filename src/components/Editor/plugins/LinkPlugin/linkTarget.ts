import { $isLinkNode, formatUrl } from "@lexical/link";
import { $unwrapNode } from "@lexical/utils";
import { $getNodeByKey, type LexicalEditor, type NodeKey } from "lexical";

/** A link in an editor, for the menu and modal acting on it outside that editor's composer. */
export interface LinkTarget {
	editor: LexicalEditor;
	key: NodeKey;
	url: string;
}

/** Points the link elsewhere, adding `https://` when the address has no protocol. */
export function setLinkUrl({ editor, key }: LinkTarget, url: string) {
	editor.update(() => {
		const link = $getNodeByKey(key);
		if ($isLinkNode(link)) link.setURL(formatUrl(url.trim()));
	});
}

/** Removes the link, keeping its text. */
export function removeLink({ editor, key }: LinkTarget) {
	editor.update(() => {
		const link = $getNodeByKey(key);
		if ($isLinkNode(link)) $unwrapNode(link);
	});
}
