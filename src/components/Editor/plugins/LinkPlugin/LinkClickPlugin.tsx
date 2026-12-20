import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isLinkNode, LinkNode } from "@lexical/link";
import { $findMatchingParent } from "@lexical/utils";
import {
	$getNearestNodeFromDOMNode,
	CLICK_COMMAND,
	COMMAND_PRIORITY_LOW,
} from "lexical";
import { useLinkOpener } from "./linkOpenerContext";
import type { LinkTarget } from "./linkTarget";

interface LinkClickPluginProps {
	/** Reports the link the right-click landed on (or `null`), so the context menu can act on it. */
	onContextMenuLink?: (link: LinkTarget | null) => void;
}

/**
 * In an editable editor a click on a link places the caret and ctrl/cmd+click opens it; in a read-only one
 * any click does. It opens, once confirmed in a modal, in the default browser rather than the webview.
 */
export function LinkClickPlugin({ onContextMenuLink }: LinkClickPluginProps) {
	const [editor] = useLexicalComposerContext();
	const { openLink } = useLinkOpener();

	useEffect(() => {
		if (!editor.hasNodes([LinkNode])) {
			throw new Error(
				"LinkClickPlugin: LinkNode not registered in editor",
			);
		}
		return editor.registerCommand(
			CLICK_COMMAND,
			event => {
				const opens =
					event.ctrlKey || event.metaKey || !editor.isEditable();
				if (!opens) return false;
				if (!(event.target instanceof Node)) return false;

				const linkNode = $linkAtDOMNode(event.target);
				if (!linkNode) return false;

				event.preventDefault();
				openLink(linkNode.getURL(), editor);
				return true;
			},
			COMMAND_PRIORITY_LOW,
		);
	}, [editor, openLink]);

	useEffect(() => {
		if (!onContextMenuLink) return;

		const handleContextMenu = (event: MouseEvent) =>
			onContextMenuLink(
				editor.read(() => {
					if (!(event.target instanceof Node)) return null;
					const link = $linkAtDOMNode(event.target);
					return (
						link && {
							editor,
							key: link.getKey(),
							url: link.getURL(),
						}
					);
				}),
			);

		return editor.registerRootListener((rootElement, prevRootElement) => {
			prevRootElement?.removeEventListener(
				"contextmenu",
				handleContextMenu,
			);
			rootElement?.addEventListener("contextmenu", handleContextMenu);
		});
	}, [editor, onContextMenuLink]);

	return null;
}

function $linkAtDOMNode(node: Node): LinkNode | null {
	const lexicalNode = $getNearestNodeFromDOMNode(node);
	return lexicalNode ? $findMatchingParent(lexicalNode, $isLinkNode) : null;
}
