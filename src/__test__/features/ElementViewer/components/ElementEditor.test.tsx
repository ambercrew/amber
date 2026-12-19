import { act, screen } from "@testing-library/react";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	getNearestEditorFromDOMNode,
	UNDO_COMMAND,
	type LexicalEditor,
} from "lexical";
import { markdownToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { AUTO_SAVE_DELAY_IN_MILLISECONDS } from "../../../../config/constants";
import ElementEditor from "../../../../features/ElementViewer/components/ElementEditor";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock("../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

const ORIGINAL = markdownToLexicalJson("Original");

async function render(onChange: (content: string) => Promise<void>) {
	renderWithProviders(
		<ElementEditor
			initialContent={ORIGINAL}
			buttons={[]}
			onChange={onChange}
		/>,
	);
	await act(async () => {});
	return getNearestEditorFromDOMNode(
		screen.getByLabelText("Rich text editor"),
	)!;
}

async function edit(editor: LexicalEditor) {
	await act(async () =>
		editor.update(() =>
			$getRoot().append(
				$createParagraphNode().append($createTextNode("Added")),
			),
		),
	);
}

async function undo(editor: LexicalEditor) {
	await act(async () => void editor.dispatchCommand(UNDO_COMMAND, undefined));
}

async function waitForAutoSave() {
	await act(
		async () =>
			void (await vi.advanceTimersByTimeAsync(
				AUTO_SAVE_DELAY_IN_MILLISECONDS,
			)),
	);
}

describe("ElementEditor", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it("Should save the original text again when a saved edit is undone", async () => {
		// Arrange

		const onChange = vi.fn((_content: string) => Promise.resolve());
		const editor = await render(onChange);
		await edit(editor);
		await waitForAutoSave();

		// Act

		await undo(editor);
		await waitForAutoSave();

		// Assert

		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenLastCalledWith(ORIGINAL);
	});

	it("Should save the original text again when an edit is undone while it's being saved", async () => {
		// Arrange

		let finishSaving = () => {};
		const onChange = vi
			.fn((_content: string) => Promise.resolve())
			.mockImplementationOnce(
				() => new Promise<void>(resolve => (finishSaving = resolve)),
			);
		const editor = await render(onChange);
		await edit(editor);
		await waitForAutoSave();

		// Act

		await undo(editor);
		await waitForAutoSave();
		await act(async () => finishSaving());

		// Assert

		expect(onChange).toHaveBeenLastCalledWith(ORIGINAL);
	});

	it("Should not save when an edit is undone before it was saved", async () => {
		// Arrange

		const onChange = vi.fn((_content: string) => Promise.resolve());
		const editor = await render(onChange);

		// Act

		await edit(editor);
		await undo(editor);
		await waitForAutoSave();

		// Assert

		expect(onChange).not.toHaveBeenCalled();
	});

	it("Should save an edit again when saving it failed", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		const onChange = vi
			.fn((_content: string) => Promise.resolve())
			.mockRejectedValueOnce(new Error("Busy"));
		const editor = await render(onChange);
		await edit(editor);
		await waitForAutoSave();

		// Act

		await undo(editor);
		await edit(editor);
		await waitForAutoSave();

		// Assert

		expect(onChange).toHaveBeenCalledTimes(2);
	});
});
