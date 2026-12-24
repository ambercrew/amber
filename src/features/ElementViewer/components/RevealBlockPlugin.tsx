import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useMainScrollElement } from "../../../components/AppLayout/appLayoutContext";
import { scrollBlockIntoView } from "../LearningAssetView/core/scrollBlockIntoView";

interface RevealBlockPluginProps {
	/** Top-level block to scroll to; nothing happens while `undefined`. */
	block: number | undefined;
	/** Changes for each request, so asking again for the same block scrolls again. */
	revealKey: string;
}

/** Scrolls an editor holding a whole element to one of its blocks, e.g. the passage an AI link points to. */
export default function RevealBlockPlugin({
	block,
	revealKey,
}: RevealBlockPluginProps) {
	const [editor] = useLexicalComposerContext();
	const scrollElement = useMainScrollElement();

	useEffect(() => {
		if (block === undefined) return;
		// Waits a frame, so the editor's content is in the DOM.
		const frame = requestAnimationFrame(() => {
			const root = editor.getRootElement();
			if (root) scrollBlockIntoView(root, block, scrollElement);
		});
		return () => cancelAnimationFrame(frame);
	}, [editor, scrollElement, block, revealKey]);

	return null;
}
