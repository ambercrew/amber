import { render, waitFor } from "@testing-library/react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical";
import { afterEach, describe, expect, it, vi } from "vitest";
import RevealBlockPlugin from "../../../../features/ElementViewer/components/RevealBlockPlugin";
import { scrollBlockIntoView } from "../../../../features/ElementViewer/LearningAssetView/core/scrollBlockIntoView";

vi.mock(
	import("../../../../features/ElementViewer/LearningAssetView/core/scrollBlockIntoView"),
);

function editor(block: number | undefined, revealKey: string) {
	return (
		<LexicalComposer
			initialConfig={{
				namespace: "test",
				onError: error => {
					throw error;
				},
				editorState: () => {
					$getRoot().append(
						$createParagraphNode().append($createTextNode("One")),
					);
				},
			}}>
			<RichTextPlugin
				contentEditable={<ContentEditable />}
				ErrorBoundary={LexicalErrorBoundary}
			/>
			<RevealBlockPlugin block={block} revealKey={revealKey} />
		</LexicalComposer>
	);
}

describe("RevealBlockPlugin", () => {
	afterEach(() => vi.clearAllMocks());

	it("Should scroll to the block again when asked with a new key", async () => {
		// Arrange

		const { rerender } = render(editor(2, "a"));
		await waitFor(() => expect(scrollBlockIntoView).toHaveBeenCalledOnce());

		// Act

		rerender(editor(2, "b"));

		// Assert

		await waitFor(() =>
			expect(scrollBlockIntoView).toHaveBeenCalledTimes(2),
		);
		expect(vi.mocked(scrollBlockIntoView).mock.lastCall?.[1]).toBe(2);
	});
});
