import { useEffect } from "react";
import { LexicalEditor } from "lexical";
import { textBlurStyle } from "../../utils/blurredTextStyle";

/** Blurs the editor's text while `blurred`. */
export function useBlurredText(editor: LexicalEditor, blurred: boolean) {
	useEffect(() => {
		if (!blurred) return;
		return editor.registerRootListener((root, previous) => {
			if (previous) Object.assign(previous.style, textBlurStyle(false));
			if (root) Object.assign(root.style, textBlurStyle(true));
		});
	}, [editor, blurred]);

	useEffect(() => {
		if (blurred) return;
		const root = editor.getRootElement();
		if (root) Object.assign(root.style, textBlurStyle(false));
	}, [editor, blurred]);
}
