import {
	createElement,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import { VisuallyHidden } from "@mantine/core";
import { useTimeout } from "@mantine/hooks";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $dfs, mergeRegister } from "@lexical/utils";
import {
	$getEditor,
	$getRoot,
	$getSelection,
	$isElementNode,
	$isRangeSelection,
	$isRootNode,
	BLUR_COMMAND,
	COMMAND_PRIORITY_CRITICAL,
	COMMAND_PRIORITY_LOW,
	CONTROLLED_TEXT_INSERTION_COMMAND,
	createCommand,
	CUT_COMMAND,
	DELETE_CHARACTER_COMMAND,
	DELETE_LINE_COMMAND,
	DELETE_WORD_COMMAND,
	type EditorState,
	type ElementNode,
	FOCUS_COMMAND,
	HISTORY_MERGE_TAG,
	INSERT_LINE_BREAK_COMMAND,
	INSERT_PARAGRAPH_COMMAND,
	type LexicalCommand,
	type LexicalEditor,
	type LexicalNode,
	PASTE_COMMAND,
	type PointType,
	type RangeSelection,
	REMOVE_TEXT_COMMAND,
	TextNode,
} from "lexical";
import { $isClozePartNode, ClozePartNode } from "./ClozePartNode";
import { type ClozeMatch, findClozes } from "./clozeSyntax";
import {
	$blockText,
	$dropEmptyHints,
	$markClozes,
	$offsetIn,
} from "./clozeText";

/** Sent when a card's clozes are hidden or shown, which only the DOM tells, for find in page to count again. */
export const HIDDEN_CLOZES_CHANGED_COMMAND = createCommand<void>(
	"HIDDEN_CLOZES_CHANGED_COMMAND",
);

/** On what a hidden cloze hides: its answer, braces and `::`, and anything in its answer that isn't text. Its
 * `{{` and `}}` stay, shown as `[` and `]` around its hint. Not `ClozeHiddenNode`'s `data-cloze-hidden`. */
const HIDDEN_ATTRIBUTE = "data-cloze-part-hidden";

/** On a shown cloze's runs while the caret isn't in it, and on escapes away from it: they're folded away, so
 * showing the answer barely moves the text, and the syntax shows only where it's edited. */
const FOLDED_ATTRIBUTE = "data-cloze-folded";

/** On what's in a cloze but isn't its text (inline code, an equation, a link), so it takes the cloze's colour
 * and tint while keeping its shape. */
const IN_CLOZE_ATTRIBUTE = "data-in-cloze";

/** The block `node` is a line of. */
function $blockOf(node: LexicalNode): ElementNode | null {
	let current: LexicalNode | null = node.getParent();
	while (current && $isElementNode(current) && current.isInline())
		current = current.getParent();
	return $isElementNode(current) ? current : null;
}

/** Every line of text in the editor, lists' items and tables' paragraphs included: the blocks holding inline
 * content, which `$blockOf` gives for their text. */
function $textBlocks(): ElementNode[] {
	return $dfs($getRoot())
		.map(({ node }) => node)
		.filter(
			(node): node is ElementNode =>
				$isElementNode(node) &&
				!$isRootNode(node) &&
				!node.isInline() &&
				node
					.getChildren()
					.every(child => !$isElementNode(child) || child.isInline()),
		);
}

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
	const clozes = findClozes($blockText(block).text).filter(match =>
		from === to
			? match.start < from && match.end > from
			: match.start < to && match.end > from,
	);
	return { block, clozes, from, to };
}

/** Whether an edit at the selection stays in one hint, the one part of a hidden cloze that shows. */
function $editsHint(backward?: boolean): boolean {
	const selection = $getSelection();
	if (!$isRangeSelection(selection)) return false;
	const anchor = selection.anchor.getNode();
	if (
		!$isClozePartNode(anchor) ||
		anchor.getPart() !== "hint" ||
		!anchor.is(selection.focus.getNode())
	)
		return false;
	if (backward === undefined || !selection.isCollapsed()) return true;
	return backward
		? selection.anchor.offset > 0
		: selection.anchor.offset < anchor.getTextContentSize();
}

/** Sets each cloze's runs' attributes: what a hidden one hides, so the CSS hides it and find in page skips it,
 * or which shown ones are folded, all but the one holding the caret. Runs are already split into their parts. */
function setClozeAttributes(editor: LexicalEditor, hidden: boolean) {
	const focused =
		editor.getRootElement()?.contains(document.activeElement) ?? false;
	editor.getEditorState().read(() => {
		const selection = $getSelection();
		const editing =
			!hidden && focused && $isRangeSelection(selection)
				? $selectedClozes(selection)
				: null;
		for (const block of $textBlocks()) {
			const { text, runs } = $blockText(block);
			const matches = findClozes(text);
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
				const isHint = isPart && node.getPart() === "hint";
				const isEscape = isPart && node.getPart() === "escape";
				// An escape outside a cloze shows only while the caret touches it or what it escapes.
				const nearCaret =
					editingHere !== null &&
					editingHere.from <= run.end + 1 &&
					editingHere.to >= run.start;
				const element = editor.getElementByKey(run.node.getKey());
				element?.toggleAttribute(
					HIDDEN_ATTRIBUTE,
					hidden && match !== undefined && !isHint,
				);
				element?.toggleAttribute(
					IN_CLOZE_ATTRIBUTE,
					match !== undefined && (!isPart || isEscape),
				);
				element?.toggleAttribute(
					FOLDED_ATTRIBUTE,
					match
						? !hidden && !unfolded.has(match.start)
						: isEscape && (hidden || !nearCaret),
				);
			}
		}
	});
}

/** Whether `node` is hidden in a cloze being asked, which find in page skips. */
export function $isHiddenInCloze(node: LexicalNode): boolean {
	if (!$isClozePartNode(node)) return false;
	return (
		$getEditor()
			.getElementByKey(node.getKey())
			?.hasAttribute(HIDDEN_ATTRIBUTE) ?? false
	);
}

const BLOCKED_NOTICE =
	"Only a cloze's hint can be edited while the card is asked";
const NOTICE_MS = 4000;

/**
 * Reads a cloze card's text's `{{answer::hint}}` syntax, marking it to be styled. While the card is asked its
 * answers are hidden, and only their hints can be edited.
 */
export function ClozeSyntaxPlugin({ answerHidden }: { answerHidden: boolean }) {
	const [editor] = useLexicalComposerContext();
	const wasHidden = useRef(answerHidden);
	const [blockedNotice, setBlockedNotice] = useState("");
	const notice = useTimeout(() => setBlockedNotice(""), NOTICE_MS);
	// Said once per run of refused edits, so a screen reader user knows why typing did nothing.
	const refuse = useEffectEvent(() => {
		setBlockedNotice(BLOCKED_NOTICE);
		notice.clear();
		notice.start();
	});

	// Registering a transform runs it on every node, so the clozes get their hints as soon as they're asked.
	useEffect(() => {
		// Shown again, the clozes lose the `...` hints they were given and nobody typed in.
		if (wasHidden.current && !answerHidden)
			editor.update(
				() => {
					for (const block of $textBlocks()) $dropEmptyHints(block);
				},
				{ tag: HISTORY_MERGE_TAG },
			);
		wasHidden.current = answerHidden;
		// Marks a block's syntax again whenever its text changes.
		const $mark = (node: TextNode) => {
			const block = $blockOf(node);
			if (block) $markClozes(block, answerHidden);
		};
		return mergeRegister(
			editor.registerNodeTransform(TextNode, $mark),
			editor.registerNodeTransform(ClozePartNode, $mark),
		);
	}, [editor, answerHidden]);

	useEffect(() => {
		const mark = () => setClozeAttributes(editor, answerHidden);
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
		editor.dispatchCommand(HIDDEN_CLOZES_CHANGED_COMMAND, undefined);
		const marking = mergeRegister(
			editor.registerUpdateListener(mark),
			markOn(FOCUS_COMMAND),
			markOn(BLUR_COMMAND),
		);
		if (!answerHidden) return marking;
		const allow = <T>(
			command: LexicalCommand<T>,
			$allowed: (payload: T) => boolean,
		) =>
			editor.registerCommand(
				command,
				payload => {
					if ($allowed(payload)) return false;
					if (payload instanceof Event) payload.preventDefault();
					refuse();
					return true;
				},
				COMMAND_PRIORITY_CRITICAL,
			);
		// Plain typing is left to the browser, which Lexical reads back, so no command would stop it.
		const guardTyping = editor.registerRootListener(root => {
			if (!root) return;
			const onBeforeInput = (event: InputEvent) => {
				if (!event.inputType.startsWith("insert")) return;
				if (editor.getEditorState().read(() => $editsHint())) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				refuse();
			};
			// An IME's composition can't be cancelled, so text composed outside a hint is undone once it ends.
			let beforeComposing: EditorState | null = null;
			const onCompositionStart = () => {
				const state = editor.getEditorState();
				beforeComposing = state.read(() => $editsHint()) ? null : state;
			};
			const onCompositionEnd = () => {
				const state = beforeComposing;
				beforeComposing = null;
				if (!state) return;
				// After Lexical has read the composed text in.
				setTimeout(() =>
					editor.setEditorState(state, { tag: HISTORY_MERGE_TAG }),
				);
				refuse();
			};
			root.addEventListener("beforeinput", onBeforeInput, true);
			root.addEventListener("compositionstart", onCompositionStart, true);
			root.addEventListener("compositionend", onCompositionEnd, true);
			return () => {
				root.removeEventListener("beforeinput", onBeforeInput, true);
				root.removeEventListener(
					"compositionstart",
					onCompositionStart,
					true,
				);
				root.removeEventListener(
					"compositionend",
					onCompositionEnd,
					true,
				);
			};
		});
		return mergeRegister(
			marking,
			guardTyping,
			allow(DELETE_CHARACTER_COMMAND, $editsHint),
			allow(DELETE_WORD_COMMAND, $editsHint),
			allow(DELETE_LINE_COMMAND, () => false),
			allow(REMOVE_TEXT_COMMAND, () => $editsHint()),
			allow(CONTROLLED_TEXT_INSERTION_COMMAND, () => $editsHint()),
			allow(PASTE_COMMAND, () => $editsHint()),
			allow(CUT_COMMAND, () => $editsHint()),
			allow(INSERT_PARAGRAPH_COMMAND, () => false),
			allow(INSERT_LINE_BREAK_COMMAND, () => false),
		);
	}, [editor, answerHidden]);

	return createElement(
		VisuallyHidden,
		{ role: "status", "aria-live": "polite" },
		blockedNotice,
	);
}
