import { useEffect } from "react";
import { LexicalEditor } from "lexical";
import { BLURRED_TEXT_STYLE } from "../../utils/blurredTextStyle";

const SHOWN_TEXT_STYLE = Object.fromEntries(
	Object.keys(BLURRED_TEXT_STYLE).map(property => [property, ""]),
);

/** Blurs the editor's text while `blurred`. */
export function useBlurredText(editor: LexicalEditor, blurred: boolean) {
	useEffect(() => {
		if (!blurred) return;
		return editor.registerRootListener((root, previous) => {
			if (previous) Object.assign(previous.style, SHOWN_TEXT_STYLE);
			if (root) Object.assign(root.style, BLURRED_TEXT_STYLE);
		});
	}, [editor, blurred]);

	useEffect(() => {
		if (blurred) return;
		const root = editor.getRootElement();
		if (root) Object.assign(root.style, SHOWN_TEXT_STYLE);
	}, [editor, blurred]);
}
