import { buildEditorFromExtensions } from "@lexical/extension";
import { RichTextExtension } from "@lexical/rich-text";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	BEFORE_INPUT_COMMAND,
	defineExtension,
} from "lexical";
import { describe, expect, it } from "vitest";
import { DragOutCopiesExtension } from "../../../../components/Editor/plugins/DragOutCopiesExtension";

function createEditorWithSelectedText() {
	return buildEditorFromExtensions(
		defineExtension({
			name: "test",
			dependencies: [RichTextExtension, DragOutCopiesExtension],
			$initialEditorState: () => {
				const text = $createTextNode("a word");
				$getRoot().append($createParagraphNode().append(text));
				text.select(0, 6);
			},
		}),
	);
}

/** Events made in a test are never trusted, so the browser's own is stood in for. */
function deleteByDrag(isTrusted: boolean) {
	const event = new InputEvent("beforeinput", {
		inputType: "deleteByDrag",
		cancelable: true,
	});
	return new Proxy(event, {
		get: (target, key) => {
			if (key === "isTrusted") return isTrusted;
			const value: unknown = Reflect.get(target, key, target);
			return typeof value === "function"
				? (value.bind(target) as unknown)
				: value;
		},
	});
}

describe("DragOutCopiesExtension", () => {
	it("Should keep the text when the browser would delete it after a drag", () => {
		// Arrange

		const editor = createEditorWithSelectedText();
		const event = deleteByDrag(true);

		// Act

		const isHandled = editor.dispatchCommand(BEFORE_INPUT_COMMAND, event);

		// Assert

		expect(isHandled).toBe(true);
		expect(event.defaultPrevented).toBe(true);
	});

	it("Should leave the event alone when Lexical moves text to another editor", () => {
		// Arrange

		const editor = createEditorWithSelectedText();
		const event = deleteByDrag(false);

		// Act

		editor.dispatchCommand(BEFORE_INPUT_COMMAND, event);
		const text = editor.read(() => $getRoot().getTextContent());

		// Assert

		expect(text).toBe("");
	});
});
