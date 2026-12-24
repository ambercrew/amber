import { RefObject } from "react";
import { useWindowEvent } from "@mantine/hooks";
import {
	isModalOpen,
	matchesShortcut,
	useAppHotkeys,
} from "../../../commands/useAppHotkeys";
import {
	CLEAR_SELECTION_SHORTCUT,
	SELECT_ALL_RESULTS_SHORTCUT,
} from "../../../config/shortcuts";

interface SelectionHotkeysOptions {
	hasSelection: boolean;
	onClear: () => void;
	onSelectAll: () => void;
}

/** Selects every result or none from the keyboard, unless a menu, a modal or a text field has its own use for the key. */
export function useSelectionHotkeys(
	browserRef: RefObject<HTMLElement | null>,
	{ hasSelection, onClear, onSelectAll }: SelectionHotkeysOptions,
) {
	function isForBrowser({ target }: KeyboardEvent) {
		// Menus and modals are rendered outside the Browser; clicking a row focuses nothing.
		const isInBrowser =
			target === document.body ||
			browserRef.current?.contains(target as Node);
		// A row's checkbox is an input too, but has no use for these keys.
		const isTextField =
			target instanceof HTMLInputElement && target.type !== "checkbox";
		return isInBrowser && !isTextField;
	}

	useAppHotkeys(
		hasSelection
			? [
					[
						CLEAR_SELECTION_SHORTCUT,
						event => {
							if (isForBrowser(event)) onClear();
						},
					],
				]
			: [],
		[],
	);

	// Not `useAppHotkeys`, which would also keep a text field from selecting its text.
	useWindowEvent("keydown", event => {
		if (
			!matchesShortcut(SELECT_ALL_RESULTS_SHORTCUT, event) ||
			isModalOpen() ||
			!isForBrowser(event)
		)
			return;
		event.preventDefault();
		onSelectAll();
	});
}
