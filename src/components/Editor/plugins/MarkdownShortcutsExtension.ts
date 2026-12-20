import {
	$createHorizontalRuleNode,
	$isHorizontalRuleNode,
	HorizontalRuleExtension,
	HorizontalRuleNode,
} from "@lexical/extension";
import {
	BOLD_STAR,
	CODE,
	type ElementTransformer,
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

/** `---`, `***` or `___` on a line of its own, then a space or Enter. */
const HORIZONTAL_RULE: ElementTransformer = {
	dependencies: [HorizontalRuleNode],
	export: node => ($isHorizontalRuleNode(node) ? "---" : null),
	regExp: /^(?:---|\*\*\*|___)\s?$/,
	replace: parentNode => {
		// The line goes on below the rule with whatever else it holds; Lexical takes the `---` out.
		parentNode.insertBefore($createHorizontalRuleNode());
		parentNode.select(0, 0);
	},
	triggerOnEnter: true,
	type: "element",
};

// No single `*` or `_`, which equations such as `$a*b*c$` and `$x_1$` are full of.
const SHORTCUTS = [
	HEADING,
	QUOTE,
	UNORDERED_LIST,
	ORDERED_LIST,
	HORIZONTAL_RULE,
	CODE,
	INLINE_CODE,
	BOLD_STAR,
	STRIKETHROUGH,
	LINK,
];

/** Formats Markdown as it's typed: headings, quotes, lists, horizontal lines, code, bold, strikethrough and links. */
export const MarkdownShortcutsExtension = defineExtension({
	name: "amber/markdown-shortcuts",
	dependencies: [CodeHighlightExtension, HorizontalRuleExtension],
	register: editor => registerMarkdownShortcuts(editor, SHORTCUTS),
});
