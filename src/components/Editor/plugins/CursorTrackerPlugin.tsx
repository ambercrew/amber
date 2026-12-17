import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
	$getNearestNodeFromDOMNode,
	$getSelection,
	$isNodeSelection,
	$isRangeSelection,
	type LexicalNode,
} from "lexical";

interface CursorTrackerPluginProps {
	/** Called with the top-level block index containing the caret. */
	onCursorMove: (blockIndex: number) => void;
}

/** The index of the block holding `node`; `null` for the root itself, e.g. a press in the gap between blocks. */
function $blockIndexOf(node: LexicalNode): number | null {
	return node.getTopLevelElement()?.getIndexWithinParent() ?? null;
}

/**
 * Reports the caret's block index as the selection changes, still right after a blur since Lexical
 * keeps the last selection; a `NodeSelection` (e.g. a clicked image) tracks its block too.
 */
export default function CursorTrackerPlugin({
	onCursorMove,
}: CursorTrackerPluginProps) {
	const [editor] = useLexicalComposerContext();

	useEffect(() => {
		return editor.registerUpdateListener(({ editorState }) => {
			editorState.read(() => {
				const selection = $getSelection();
				const node = $isRangeSelection(selection)
					? selection.focus.getNode()
					: $isNodeSelection(selection)
						? selection.getNodes()[0]
						: undefined;
				const blockIndex = node ? $blockIndexOf(node) : null;
				if (blockIndex !== null) onCursorMove(blockIndex);
			});
		});
	}, [editor, onCursorMove]);

	// Right-clicking a decorator node (e.g. an image) leaves the selection where it was, so track the
	// block under the pointer from the native contextmenu event.
	useEffect(() => {
		function handleContextMenu(event: MouseEvent) {
			editor.read(() => {
				const node = $getNearestNodeFromDOMNode(event.target as Node);
				const blockIndex = node ? $blockIndexOf(node) : null;
				if (blockIndex !== null) onCursorMove(blockIndex);
			});
		}

		return editor.registerRootListener((rootElement, prevRootElement) => {
			prevRootElement?.removeEventListener(
				"contextmenu",
				handleContextMenu,
			);
			rootElement?.addEventListener("contextmenu", handleContextMenu);
		});
	}, [editor, onCursorMove]);

	return null;
}
