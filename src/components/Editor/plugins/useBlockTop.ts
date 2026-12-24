import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useTrackedBlock } from "./useTrackedBlock";

/** Top (px) of the root's `blockIndex`th block relative to the editor's anchor (`root.parentElement`), or `null` until measured.
 * Follows that block by node key after the first lookup, so edits above it don't move the result; re-measures on updates and resizes. */
export function useBlockTop(blockIndex: number): number | null {
	const [editor] = useLexicalComposerContext();
	const [top, setTop] = useState<number | null>(null);
	const getBlock = useTrackedBlock(editor, blockIndex);

	useEffect(() => {
		const measure = () => {
			const anchor = editor.getRootElement()?.parentElement;
			const block = getBlock();
			if (!anchor || !block) return;
			setTop(
				block.getBoundingClientRect().top -
					anchor.getBoundingClientRect().top,
			);
		};

		// Deferred a frame: a block just swapped in from a placeholder hasn't painted its real geometry yet.
		const raf = requestAnimationFrame(measure);
		const unregisterUpdate = editor.registerUpdateListener(measure);
		const root = editor.getRootElement();
		const resizeObserver =
			typeof ResizeObserver === "undefined"
				? null
				: // Rendered before this layout paints, or what's placed by it would show a frame where the block was.
					new ResizeObserver(() => flushSync(measure));
		if (root) resizeObserver?.observe(root);
		return () => {
			cancelAnimationFrame(raf);
			unregisterUpdate();
			resizeObserver?.disconnect();
		};
	}, [editor, getBlock]);

	return top;
}
