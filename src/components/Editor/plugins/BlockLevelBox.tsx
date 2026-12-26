import { ReactNode, useEffect, useRef } from "react";
import { Box } from "@mantine/core";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useTrackedBlock } from "./useTrackedBlock";

interface BlockLevelBoxProps {
	/** Index among the root's children. Its block is followed by node key after the first lookup, so edits above don't matter. */
	block: number;
	children: ReactNode;
}

/** A box without height, as wide as the editor's anchor and level with a block's top, for what's drawn beside
 * that block; hidden until measured. */
export default function BlockLevelBox({ block, children }: BlockLevelBoxProps) {
	const [editor] = useLexicalComposerContext();
	const boxRef = useRef<HTMLDivElement>(null);
	const getBlock = useTrackedBlock(editor, block);

	useEffect(() => {
		// Moved without a render, as one inside a ResizeObserver also applies every other pending update there,
		// and what those resize logs a ResizeObserver loop.
		const place = () => {
			const box = boxRef.current;
			const anchor = editor.getRootElement()?.parentElement;
			const element = getBlock();
			if (!box || !anchor || !element) return;
			const top =
				element.getBoundingClientRect().top -
				anchor.getBoundingClientRect().top;
			box.style.top = `${top}px`;
			box.style.visibility = "";
		};

		// Deferred a frame: a block just swapped in from a placeholder hasn't painted its real geometry yet.
		const raf = requestAnimationFrame(place);
		const unregisterUpdate = editor.registerUpdateListener(place);
		const root = editor.getRootElement();
		// Runs before the new layout paints, or the box would show a frame where the block was.
		const resizeObserver =
			typeof ResizeObserver === "undefined"
				? null
				: new ResizeObserver(place);
		if (root) resizeObserver?.observe(root);
		return () => {
			cancelAnimationFrame(raf);
			unregisterUpdate();
			resizeObserver?.disconnect();
		};
	}, [editor, getBlock]);

	return (
		<Box
			ref={boxRef}
			pos="absolute"
			left={0}
			right={0}
			style={{ visibility: "hidden" }}>
			{children}
		</Box>
	);
}
