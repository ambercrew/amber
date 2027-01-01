import {
	BEFORE_INPUT_COMMAND,
	COMMAND_PRIORITY_CRITICAL,
	defineExtension,
} from "lexical";

/**
 * Copies text dragged out of the editors, such as into the AI chat, where the browser would move it. Lexical moves
 * text between its editors with an event of its own, which isn't trusted.
 */
export const DragOutCopiesExtension = defineExtension({
	name: "amber/drag-out-copies",
	register: editor =>
		editor.registerCommand(
			BEFORE_INPUT_COMMAND,
			event => {
				if (event.inputType !== "deleteByDrag" || !event.isTrusted)
					return false;
				event.preventDefault();
				return true;
			},
			COMMAND_PRIORITY_CRITICAL,
		),
});
