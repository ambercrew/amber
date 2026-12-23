import { RefObject } from "react";
import { useAppHotkeys } from "../../../commands/useAppHotkeys";
import { CLEAR_SELECTION_SHORTCUT } from "../../../config/shortcuts";

/** Clears the Browser's selection on Escape, unless a menu, a modal or a text field has the focus and so its own use for it. */
export function useClearSelectionHotkey(
	browserRef: RefObject<HTMLElement | null>,
	hasSelection: boolean,
	onClear: () => void,
) {
	function handleEscape({ target }: KeyboardEvent) {
		// Menus and modals are rendered outside the Browser; clicking a row focuses nothing.
		const isInBrowser =
			target === document.body ||
			browserRef.current?.contains(target as Node);
		// A row's checkbox is an input too, but has no use for Escape.
		const isTextField =
			target instanceof HTMLInputElement && target.type !== "checkbox";
		if (isInBrowser && !isTextField) onClear();
	}

	useAppHotkeys(
		hasSelection ? [[CLEAR_SELECTION_SHORTCUT, handleEscape]] : [],
		[],
	);
}
