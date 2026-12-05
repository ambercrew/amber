import { useCallback, useEffect, useRef } from "react";
import { $getNearestNodeFromDOMNode, LexicalEditor, NodeKey } from "lexical";

/** A getter for the root's `blockIndex`th block (else its last), followed by node key once found, so
 * edits above it don't move it until `blockIndex` changes; `null` while the root has none. */
export function useTrackedBlock(
	editor: LexicalEditor,
	blockIndex: number,
): () => HTMLElement | null {
	const keyRef = useRef<NodeKey | null>(null);
	useEffect(() => {
		keyRef.current = null;
	}, [blockIndex]);

	return useCallback(() => {
		const tracked = keyRef.current
			? editor.getElementByKey(keyRef.current)
			: null;
		if (tracked) return tracked;
		const root = editor.getRootElement();
		const block = (root?.children[blockIndex] ??
			root?.lastElementChild ??
			null) as HTMLElement | null;
		if (block)
			editor.getEditorState().read(
				() => {
					keyRef.current =
						$getNearestNodeFromDOMNode(block)?.getKey() ?? null;
				},
				{ editor },
			);
		return block;
	}, [editor, blockIndex]);
}
