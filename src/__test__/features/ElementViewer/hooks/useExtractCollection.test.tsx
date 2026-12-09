import { act, renderHook } from "@testing-library/react";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	createEditor,
} from "lexical";
import {
	createExtract,
	getElementById,
	updateExtract,
} from "../../../../api/elements/api/elementsApi";
import { useExtractCollection } from "../../../../features/ElementViewer/hooks/useExtractCollection";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";

vi.mock(import("../../../../api/elements/api/elementsApi"));

function selection(text: string) {
	const editor = createEditor({
		namespace: "collection-test",
		onError: error => {
			throw error;
		},
	});
	editor.setRootElement(document.createElement("div"));
	editor.update(
		() => {
			const node = $createTextNode(text).toggleFormat("bold");
			$getRoot().append($createParagraphNode().append(node));
			node.select(0, text.length);
		},
		{ discrete: true },
	);
	return editor;
}

function target(content: string): AnyElementDto {
	return { type: "extract", data: { content } } as AnyElementDto;
}

describe("useExtractCollection", () => {
	it("Should skip stale node keys when the source is replaced with identical content during saving", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "extract", id: "source" }),
		);
		const editor = selection("Unchanged text");
		const link = vi.spyOn(editor, "dispatchCommand");
		vi.mocked(createExtract).mockImplementationOnce(async () => {
			editor.setEditorState(
				editor.parseEditorState(editor.getEditorState().toJSON()),
			);
		});

		// Act
		await act(() => result.current.add(editor));

		// Assert
		expect(result.current.collection?.count).toBe(1);
		expect(link).not.toHaveBeenCalled();
		expect(result.current.linkWarning).toContain(
			"source changed or closed",
		);
	});

	it("Should keep collecting into the saved extract when the source editor is replaced during a save", async () => {
		// Arrange

		const { result, rerender } = renderHook(() =>
			useExtractCollection({ type: "learningAsset", id: "article" }),
		);
		const oldEditor = selection("First");
		const link = vi.spyOn(oldEditor, "dispatchCommand");
		vi.mocked(createExtract).mockImplementationOnce(async () => {
			oldEditor.setRootElement(null);
		});
		vi.mocked(getElementById).mockResolvedValueOnce(
			target(htmlToLexicalJson("<p>First</p>")),
		);

		// Act

		await act(() => result.current.add(oldEditor));
		const id = result.current.collection!.id;
		const warning = result.current.linkWarning;
		rerender();
		await act(() => result.current.add(selection("After refresh")));

		// Assert

		expect(link).not.toHaveBeenCalled();
		expect(warning).toContain("source changed or closed");
		expect(createExtract).toHaveBeenCalledTimes(1);
		expect(result.current.collection).toEqual({ id, count: 2 });
		const saved = vi.mocked(updateExtract).mock.calls[0][0];
		expect(saved.id).toBe(id);
		expect(saved.content).toMatch(/First.*After refresh/);
	});

	it("Should append to an empty extract when its existing content has been cleared", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "learningAsset", id: "article" }),
		);
		await act(() => result.current.add(selection("First")));
		vi.mocked(getElementById).mockResolvedValueOnce(target(""));

		// Act
		await act(() => result.current.add(selection("Second")));

		// Assert
		expect(result.current.errorMessage).toBeNull();
		expect(vi.mocked(updateExtract).mock.calls[0][0].content).toContain(
			"Second",
		);
	});

	it("Should append selections in order and retain formatting and target edits when collecting across editors", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "learningAsset", id: "article" }),
		);
		const first = selection("First passage");
		const second = selection("Second passage");
		const link = vi.spyOn(second, "dispatchCommand");
		vi.mocked(getElementById).mockResolvedValue(
			target(htmlToLexicalJson("<p>First passage, edited</p>")),
		);

		// Act
		await act(() => result.current.add(first));
		const id = result.current.collection!.id;
		await act(() => result.current.add(second));

		// Assert
		expect(createExtract).toHaveBeenCalledTimes(1);
		expect(vi.mocked(createExtract).mock.calls[0][0].meta.parent).toEqual({
			type: "learningAsset",
			id: "article",
		});
		expect(getElementById).toHaveBeenCalledWith({ type: "extract", id });
		const saved = vi.mocked(updateExtract).mock.calls[0][0];
		expect(saved.id).toBe(id);
		expect(saved.content).toMatch(/First passage, edited.*Second passage/);
		const savedNodes = JSON.parse(saved.content) as {
			root: { children: { children: { format: number }[] }[] };
		};
		expect(savedNodes.root.children[1].children[0].format).toBe(1);
		expect(link).toHaveBeenCalledWith(CREATE_HIGHLIGHT_COMMAND, {
			id,
			color: "yellow",
		});
		expect(result.current.collection?.count).toBe(2);
	});

	it("Should retain the collection and omit a source link when an append fails", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "extract", id: "source" }),
		);
		await act(() => result.current.add(selection("First")));
		const editor = selection("Second");
		const link = vi.spyOn(editor, "dispatchCommand");
		vi.mocked(getElementById).mockRejectedValueOnce(new Error("Offline"));
		const log = vi.spyOn(console, "error").mockImplementation(() => {});

		// Act
		await act(() => result.current.add(editor));

		// Assert
		expect(result.current.collection?.count).toBe(1);
		expect(result.current.errorMessage).toBe("Offline");
		expect(link).not.toHaveBeenCalled();
		log.mockRestore();
	});

	it("Should start a new extract when collection is finished", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "card", id: "card" }),
		);
		await act(() => result.current.add(selection("First")));
		const firstId = result.current.collection!.id;

		// Act
		act(() => result.current.finish());
		await act(() => result.current.add(selection("Second")));

		// Assert
		expect(result.current.collection?.id).not.toBe(firstId);
		expect(result.current.collection?.count).toBe(1);
		expect(createExtract).toHaveBeenCalledTimes(2);
	});

	it("Should ignore simultaneous additions when a save is pending", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "extract", id: "source" }),
		);
		let resolve!: () => void;
		vi.mocked(createExtract).mockReturnValueOnce(
			new Promise<void>(done => {
				resolve = done;
			}),
		);

		// Act
		await act(async () => {
			const saving = result.current.add(selection("First"));
			await result.current.add(selection("Duplicate"));
			result.current.finish();
			resolve();
			await saving;
		});

		// Assert
		expect(createExtract).toHaveBeenCalledTimes(1);
		expect(result.current.collection?.count).toBe(1);
	});

	it("Should keep the saved piece without marking stale offsets when the source changes during saving", async () => {
		// Arrange
		const { result } = renderHook(() =>
			useExtractCollection({ type: "extract", id: "source" }),
		);
		const editor = selection("Before");
		const link = vi.spyOn(editor, "dispatchCommand");
		vi.mocked(createExtract).mockImplementationOnce(async () => {
			editor.update(
				() => {
					$getRoot().append(
						$createParagraphNode().append(
							$createTextNode("Changed"),
						),
					);
				},
				{ discrete: true },
			);
		});

		// Act
		await act(() => result.current.add(editor));

		// Assert
		expect(result.current.collection?.count).toBe(1);
		expect(link).not.toHaveBeenCalled();
		expect(result.current.linkWarning).toContain("source changed");
	});
});
