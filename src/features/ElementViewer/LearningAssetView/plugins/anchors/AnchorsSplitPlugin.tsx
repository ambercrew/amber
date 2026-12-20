import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useSplit } from "../../core/readerCoreContext";
import { useAnchorsContext } from "./anchorsContext";

/** Lists this split's live editor, so a link finds its target there even before an edit is saved. */
export default function AnchorsSplitPlugin() {
	const seq = useSplit();
	const [editor] = useLexicalComposerContext();
	const { registerSplit } = useAnchorsContext();

	useEffect(() => registerSplit(seq, editor), [registerSplit, seq, editor]);

	return null;
}
