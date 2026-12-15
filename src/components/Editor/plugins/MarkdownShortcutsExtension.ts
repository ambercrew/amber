import {
	BOLD_STAR,
	CODE,
	HEADING,
	INLINE_CODE,
	LINK,
	ORDERED_LIST,
	QUOTE,
	registerMarkdownShortcuts,
	STRIKETHROUGH,
	UNORDERED_LIST,
} from "@lexical/markdown";
import { defineExtension } from "lexical";
import { CodeHighlightExtension } from "./CodeHighlightPlugin/CodeHighlightExtension";

// No single `*` or `_`, which equations such as `$a*b*c$` and `$x_1$` are full of.
const SHORTCUTS = [
	HEADING,
	QUOTE,
	UNORDERED_LIST,
	ORDERED_LIST,
	CODE,
	INLINE_CODE,
	BOLD_STAR,
	STRIKETHROUGH,
	LINK,
];

/** Formats Markdown as it's typed: headings, quotes, lists, code, bold, strikethrough and links. */
export const MarkdownShortcutsExtension = defineExtension({
	name: "amber/markdown-shortcuts",
	dependencies: [CodeHighlightExtension],
	register: editor => registerMarkdownShortcuts(editor, SHORTCUTS),
});
