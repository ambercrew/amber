import { useEffect, useLayoutEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isCodeNode, CodeHighlightNode, CodeNode } from "@lexical/code-core";
import { $dfs, $findMatchingParent, mergeRegister } from "@lexical/utils";
import {
	$getSelection,
	$isElementNode,
	$isRangeSelection,
	$isTextNode,
	BLUR_COMMAND,
	COMMAND_PRIORITY_CRITICAL,
	COMMAND_PRIORITY_LOW,
	type ElementNode,
	FOCUS_COMMAND,
	HISTORIC_TAG,
	HISTORY_MERGE_TAG,
	INDENT_CONTENT_COMMAND,
	KEY_ARROW_DOWN_COMMAND,
	KEY_ARROW_UP_COMMAND,
	KEY_TAB_COMMAND,
	type LexicalCommand,
	type LexicalEditor,
	MOVE_TO_END,
	MOVE_TO_START,
	OUTDENT_CONTENT_COMMAND,
	type PointType,
	type RangeSelection,
	SKIP_DOM_SELECTION_TAG,
	SKIP_SCROLL_INTO_VIEW_TAG,
	TextNode,
} from "lexical";
import { registerClozeHints } from "./clozeHints";
import { $isClozePartNode, ClozePartNode } from "./ClozePartNode";
import { $isClozeTokenNode } from "./ClozeTokenNode";
import type { ClozeMatch } from "./clozeSyntax";
import {
	$blockOf,
	$blockText,
	$markClozes,
	$offsetIn,
	$textBlocks,
	$tokenizeClozes,
	$unmarkCode,
} from "./clozeText";

const isFocused = (editor: LexicalEditor) =>
	editor.getRootElement()?.contains(document.activeElement) ?? false;

/** On a shown cloze's runs while the caret isn't in it, and on escapes away from it: they're folded away, so
 * showing the answer barely moves the text, and the syntax shows only where it's edited. */
const FOLDED_ATTRIBUTE = "data-cloze-folded";

/** On what's in a cloze but isn't its text (inline code, an equation), so it takes the cloze's colour
 * and tint. */
const IN_CLOZE_ATTRIBUTE = "data-in-cloze";

/** The block a point is in: its node's, or the node itself when the point is in a block. */
function $blockAt(point: PointType): ElementNode | null {
	const node = point.getNode();
	return $blockOf(node) ?? ($isElementNode(node) ? node : null);
}

/** The clozes the selection touches, in its block; none when it spans blocks. */
function $selectedClozes(selection: RangeSelection): {
	block: ElementNode;
	clozes: ClozeMatch[];
	from: number;
	to: number;
} | null {
	const [start, end] = selection.getStartEndPoints() ?? [];
	if (!start || !end) return null;
	const block = $blockAt(start);
	const endBlock = $blockAt(end);
	if (!block || !endBlock || !block.is(endBlock)) return null;
	const [from, to] = [$offsetIn(block, start), $offsetIn(block, end)].sort(
		(a, b) => a - b,
	);
	// A caret touches the cloze it's inside; a selection, any it overlaps.
	const clozes = $blockText(block).clozes.filter(match =>
		from === to
			? match.start < from && match.end > from
			: match.start < to && match.end > from,
	);
	return { block, clozes, from, to };
}

/** Folds each cloze, and each escape, but those the caret is in. Runs are already split into their parts. */
function setClozeAttributes(editor: LexicalEditor) {
	const focused = isFocused(editor);
	editor.getEditorState().read(() => {
		const selection = $getSelection();
		const editing =
			focused && $isRangeSelection(selection)
				? $selectedClozes(selection)
				: null;
		for (const block of $textBlocks()) {
			const { runs, clozes: matches } = $blockText(block);
			const editingHere = editing?.block.is(block) ? editing : null;
			const unfolded = new Set(
				editingHere?.clozes.map(match => match.start) ?? [],
			);
			for (const run of runs) {
				const match = matches.find(
					match => run.start >= match.start && run.end <= match.end,
				);
				const { node } = run;
				const isPart = $isClozePartNode(node);
				const isEscape = isPart && node.getPart() === "escape";
				// An escape outside a cloze shows only while the caret touches it or what it escapes.
				const nearCaret =
					editingHere !== null &&
					editingHere.from <= run.end + 1 &&
					editingHere.to >= run.start;
				const element = editor.getElementByKey(run.node.getKey());
				element?.toggleAttribute(
					IN_CLOZE_ATTRIBUTE,
					match !== undefined && (!isPart || isEscape),
				);
				element?.toggleAttribute(
					FOLDED_ATTRIBUTE,
					match ? !unfolded.has(match.start) : isEscape && !nearCaret,
				);
			}
		}
	});
}

/** Turns the text's clozes into what they are now, tokens while asked and text else, by marking them changed. */
function $convertAll() {
	for (const { node } of $dfs())
		if (
			$isCodeNode(node) ||
			$isClozeTokenNode(node) ||
			($isTextNode(node) && !$isCodeNode($blockOf(node)))
		)
			node.markDirty();
}

/** The selected code blocks that hold clozes. */
function $selectedClozeCode(): CodeNode[] {
	const selection = $getSelection();
	if (!$isRangeSelection(selection)) return [];
	const blocks = [selection.anchor, selection.focus].map(point =>
		$findMatchingParent(point.getNode(), $isCodeNode),
	);
	return [...new Set(blocks)].filter(
		(block): block is CodeNode =>
			block !== null &&
			$blockText(block).runs.some(
				({ node }) => $isClozePartNode(node) || $isClozeTokenNode(node),
			),
	);
}

/** Lexical's keys for code know only code tokens, so a cloze would make them fail or stop at it. */
function registerCodeKeys(editor: LexicalEditor) {
	const $unmark = () => {
		$selectedClozeCode().forEach($unmarkCode);
		return false;
	};
	const $unmarkToShift = (event: KeyboardEvent) =>
		event.altKey ? $unmark() : false;
	// Taken without preventing it, so the browser moves the caret.
	const $leaveToBrowser = () => $selectedClozeCode().length > 0;
	const on = <T>(command: LexicalCommand<T>, $run: (payload: T) => boolean) =>
		editor.registerCommand(command, $run, COMMAND_PRIORITY_CRITICAL);
	return mergeRegister(
		on(KEY_TAB_COMMAND, $unmark),
		on(INDENT_CONTENT_COMMAND, $unmark),
		on(OUTDENT_CONTENT_COMMAND, $unmark),
		on(KEY_ARROW_UP_COMMAND, $unmarkToShift),
		on(KEY_ARROW_DOWN_COMMAND, $unmarkToShift),
		on(MOVE_TO_START, $leaveToBrowser),
		on(MOVE_TO_END, $leaveToBrowser),
	);
}

/**
 * Reads a cloze card's text's `{{answer::hint}}` syntax, marking it to be styled. While the card is asked each
 * cloze is one token, its answer out of the text, so all else edits as any text does.
 */
export function ClozeSyntaxPlugin({ answerHidden }: { answerHidden: boolean }) {
	const [editor] = useLexicalComposerContext();

	// Before the browser paints, so an answer never flashes.
	useLayoutEffect(() => {
		// The editor's own change, not the user's, so it's neither saved nor undone, and moves nothing.
		const convert = () =>
			editor.update($convertAll, {
				tag: [
					HISTORY_MERGE_TAG,
					SKIP_SCROLL_INTO_VIEW_TAG,
					...(isFocused(editor) ? [] : [SKIP_DOM_SELECTION_TAG]),
				],
			});
		// Marks a block's syntax again whenever its text changes.
		const $markBlock = (block: ElementNode) => {
			// A composition would break if its text were replaced; it marks the text again when it ends.
			if (editor.isComposing()) return;
			if (answerHidden) $tokenizeClozes(block);
			if (block.isAttached()) $markClozes(block);
		};
		const $mark = (node: TextNode) => {
			const block = $blockOf(node);
			// Code is many tokens, so it's marked once for all of them, by its own transform.
			if ($isCodeNode(block)) block.markDirty();
			else if (block) $markBlock(block);
		};
		convert();
		return mergeRegister(
			editor.registerNodeTransform(TextNode, $mark),
			editor.registerNodeTransform(CodeHighlightNode, $mark),
			editor.registerNodeTransform(CodeNode, $markBlock),
			editor.registerNodeTransform(ClozePartNode, $mark),
			// Undoing past showing the answer brings back the other form, and runs no transforms.
			editor.registerUpdateListener(({ tags }) => {
				if (tags.has(HISTORIC_TAG)) convert();
			}),
		);
	}, [editor, answerHidden]);

	useEffect(() => {
		const mark = () => setClozeAttributes(editor);
		const markOn = (command: LexicalCommand<FocusEvent>) =>
			editor.registerCommand(
				command,
				() => {
					mark();
					return false;
				},
				COMMAND_PRIORITY_LOW,
			);
		mark();
		return mergeRegister(
			editor.registerUpdateListener(mark),
			markOn(FOCUS_COMMAND),
			markOn(BLUR_COMMAND),
		);
	}, [editor]);

	useEffect(() => registerCodeKeys(editor), [editor]);

	useEffect(
		() => (answerHidden ? registerClozeHints(editor) : undefined),
		[editor, answerHidden],
	);

	return null;
}
