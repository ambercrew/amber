import {
	$createCodeNode,
	CodeHighlightNode,
	CodeNode,
} from "@lexical/code-core";
import { ShikiTokenizer } from "@lexical/code-shiki";
import { $createTextNode, $isTextNode, createEditor } from "lexical";

export interface CodeToken {
	text: string;
	/** Its CSS, empty for text in the block's own color. */
	style: string;
}

export interface TokenizedCode {
	tokens: CodeToken[];
	/** The block's own CSS: the theme's background and text color. */
	style: string;
}

/**
 * Splits code outside an editor into the tokens the editor would color. Its theme and language must be loaded.
 * It runs in a throwaway editor, as Lexical only shares its Shiki highlighter through its nodes.
 */
export function tokenizeCode(
	text: string,
	language: string,
	theme: string,
): TokenizedCode {
	const editor = createEditor({
		nodes: [CodeNode, CodeHighlightNode],
		onError: error => {
			throw error;
		},
	});
	let result: TokenizedCode = { tokens: [], style: "" };
	editor.update(
		() => {
			const code = $createCodeNode(language, theme);
			code.append($createTextNode(text));
			const tokens = ShikiTokenizer.$tokenize(code, language).map(
				node => ({
					text: node.getTextContent(),
					style: $isTextNode(node) ? node.getStyle() : "",
				}),
			);
			result = { tokens, style: code.getStyle() };
		},
		{ discrete: true },
	);
	return result;
}
