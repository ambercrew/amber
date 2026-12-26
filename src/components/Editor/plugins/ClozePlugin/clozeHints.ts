import { mergeRegister } from "@lexical/utils";
import {
	$getAdjacentNode,
	$getNearestNodeFromDOMNode,
	$getSelection,
	$isRangeSelection,
	COMMAND_PRIORITY_HIGH,
	KEY_ARROW_LEFT_COMMAND,
	KEY_ARROW_RIGHT_COMMAND,
	type LexicalCommand,
	type LexicalEditor,
} from "lexical";
import {
	$isClozeTokenNode,
	CLOZE_HINT_ATTRIBUTE,
	CLOZE_TOKEN_ATTRIBUTE,
	readHint,
} from "./ClozeTokenNode";

type Side = "before" | "after";

const hintAt = (target: EventTarget | null) =>
	target instanceof Element
		? target.closest<HTMLElement>(`[${CLOZE_HINT_ATTRIBUTE}]`)
		: null;

/** Puts the caret in a hint, at its start or end. */
function enterHint(field: HTMLElement, atStart: boolean) {
	field.focus({ preventScroll: true });
	getSelection()?.selectAllChildren(field);
	if (atStart) getSelection()?.collapseToStart();
	else getSelection()?.collapseToEnd();
}

/** Whether the caret is at the hint's start or end, with nothing selected. */
function isCaretAtEdge(field: HTMLElement, side: Side): boolean {
	const selection = getSelection();
	if (!selection?.isCollapsed || !selection.anchorNode) return false;
	const range = document.createRange();
	range.selectNodeContents(field);
	if (side === "before")
		range.setEnd(selection.anchorNode, selection.anchorOffset);
	else range.setStart(selection.anchorNode, selection.anchorOffset);
	return range.toString() === "";
}

/** The side of the hint a key leaves it by, or `null` when it acts inside it. */
function sideLeftBy(event: KeyboardEvent, field: HTMLElement): Side | null {
	if (event.shiftKey || event.isComposing) return null;
	const rtl = getComputedStyle(field).direction === "rtl";
	switch (event.key) {
		case "Enter":
		case "Escape":
			return "after";
		case "ArrowUp":
			return "before";
		case "ArrowDown":
			return "after";
		case "ArrowLeft":
		case "ArrowRight": {
			const side =
				(event.key === "ArrowLeft") !== rtl ? "before" : "after";
			return isCaretAtEdge(field, side) ? side : null;
		}
		case "Backspace":
			return isCaretAtEdge(field, "before") ? "before" : null;
		case "Delete":
			return isCaretAtEdge(field, "after") ? "after" : null;
		default:
			return null;
	}
}

/** App shortcuts, like the command palette's, still work from a hint; what edits text stays in it. */
const isAppShortcut = (event: KeyboardEvent) =>
	(event.ctrlKey || event.metaKey) && /^[^abciuvxyz]$/i.test(event.key);

/**
 * Makes the hints of the asked text's tokens editable in place. Each is an editable island of its own, which the
 * browser edits by itself, so this only saves what's typed and moves the caret in and out.
 */
export function registerClozeHints(editor: LexicalEditor): () => void {
	const leave = (field: HTMLElement, side: Side) => {
		editor.getRootElement()?.focus({ preventScroll: true });
		editor.update(
			() => {
				const node = $getNearestNodeFromDOMNode(field);
				if (!$isClozeTokenNode(node)) return;
				if (side === "before") node.selectPrevious();
				else node.selectNext(0, 0);
			},
			{ discrete: true },
		);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const field = hintAt(event.target);
		if (!field || isAppShortcut(event)) return;
		event.stopPropagation();
		// The browser would select the whole text.
		if (
			(event.ctrlKey || event.metaKey) &&
			event.key.toLowerCase() === "a"
		) {
			event.preventDefault();
			getSelection()?.selectAllChildren(field);
			return;
		}
		const side = sideLeftBy(event, field);
		if (!side) return;
		event.preventDefault();
		leave(field, side);
		if (event.key === "ArrowUp" || event.key === "ArrowDown")
			getSelection()?.modify(
				"move",
				event.key === "ArrowUp" ? "backward" : "forward",
				"line",
			);
	};

	const onInput = (event: Event) => {
		const field = hintAt(event.target);
		if (!field) return;
		event.stopPropagation();
		editor.update(() => {
			const node = $getNearestNodeFromDOMNode(field);
			if ($isClozeTokenNode(node)) node.setHint(readHint(field));
		});
	};

	// A hint is one line of plain text.
	const onBeforeInput = (event: InputEvent) => {
		if (!hintAt(event.target)) return;
		event.stopPropagation();
		if (/^(format|insertParagraph|insertLineBreak)/.test(event.inputType))
			event.preventDefault();
	};
	const onPaste = (event: ClipboardEvent) => {
		if (!hintAt(event.target)) return;
		event.stopPropagation();
		event.preventDefault();
		const text = event.clipboardData?.getData("text/plain") ?? "";
		// The one way to insert text that the browser's own undo takes back.
		document.execCommand("insertText", false, text.replace(/\s+/g, " "));
	};
	const onDrop = (event: Event) => {
		if (hintAt(event.target)) event.preventDefault();
	};
	const keepIn = (event: Event) => {
		if (hintAt(event.target)) event.stopPropagation();
	};

	// A press on a cloze's brackets counts as one on its hint.
	const onMouseDown = (event: MouseEvent) => {
		if (hintAt(event.target) || !(event.target instanceof Element)) return;
		const field = event.target
			.closest(`[${CLOZE_TOKEN_ATTRIBUTE}]`)
			?.querySelector<HTMLElement>(`[${CLOZE_HINT_ATTRIBUTE}]`);
		if (!field || event.button !== 0 || event.shiftKey) return;
		event.preventDefault();
		const { left, width } = field.getBoundingClientRect();
		enterHint(field, event.clientX < left + width / 2);
	};

	const listeners: [string, (event: never) => void][] = [
		["keydown", onKeyDown],
		["beforeinput", onBeforeInput],
		["input", onInput],
		["paste", onPaste],
		["drop", onDrop],
		["copy", keepIn],
		["cut", keepIn],
		["compositionstart", keepIn],
		["compositionend", keepIn],
		["mousedown", onMouseDown],
	];

	/** Moves the caret from the text into the hint of the cloze beside it. */
	const enterOn = (command: LexicalCommand<KeyboardEvent>, right: boolean) =>
		editor.registerCommand(
			command,
			event => {
				if (
					event.shiftKey ||
					event.ctrlKey ||
					event.altKey ||
					event.metaKey
				)
					return false;
				const selection = $getSelection();
				const root = editor.getRootElement();
				if (
					!$isRangeSelection(selection) ||
					!selection.isCollapsed() ||
					!root
				)
					return false;
				const block = editor.getElementByKey(
					selection.anchor.getNode().getKey(),
				);
				const rtl = getComputedStyle(block ?? root).direction === "rtl";
				const forward = right !== rtl;
				const node = $getAdjacentNode(selection.focus, !forward);
				if (!$isClozeTokenNode(node)) return false;
				const field = editor
					.getElementByKey(node.getKey())
					?.querySelector<HTMLElement>(`[${CLOZE_HINT_ATTRIBUTE}]`);
				if (!field) return false;
				event.preventDefault();
				enterHint(field, forward);
				return true;
			},
			COMMAND_PRIORITY_HIGH,
		);

	return mergeRegister(
		// Captured, before Lexical's own listeners take the event for one in the text.
		editor.registerRootListener((root, prevRoot) => {
			for (const [type, listener] of listeners) {
				prevRoot?.removeEventListener(
					type,
					listener as EventListener,
					true,
				);
				root?.addEventListener(type, listener as EventListener, true);
			}
		}),
		enterOn(KEY_ARROW_LEFT_COMMAND, false),
		enterOn(KEY_ARROW_RIGHT_COMMAND, true),
	);
}
