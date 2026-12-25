import { act, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical";
import BlockLevelBox from "../../../../components/Editor/plugins/BlockLevelBox";

describe("BlockLevelBox", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("Should move with its block before the layout paints when the editor resizes", async () => {
		// Arrange

		let resized: () => void = () => undefined;
		vi.stubGlobal(
			"ResizeObserver",
			class {
				constructor(callback: () => void) {
					resized = callback;
				}
				observe = vi.fn();
				disconnect = vi.fn();
			},
		);
		let blockTop = 10;
		vi.spyOn(
			HTMLElement.prototype,
			"getBoundingClientRect",
		).mockImplementation(function (this: HTMLElement) {
			return { top: this.tagName === "P" ? blockTop : 0 } as DOMRect;
		});
		render(
			<LexicalComposer
				initialConfig={{
					namespace: "test",
					onError: error => {
						throw error;
					},
					editorState: () => {
						$getRoot().append(
							$createParagraphNode().append(
								$createTextNode("text"),
							),
						);
					},
				}}>
				<RichTextPlugin
					contentEditable={<ContentEditable />}
					ErrorBoundary={LexicalErrorBoundary}
				/>
				<BlockLevelBox block={0}>Marker</BlockLevelBox>
			</LexicalComposer>,
			{ wrapper: MantineProvider },
		);
		await act(async () => {
			await new Promise(resolve => requestAnimationFrame(resolve));
		});
		const marker = screen.getByText("Marker");
		const before = marker.style.top;

		// Act

		blockTop = 250;
		// Outside `act`, which would hide it waiting for a render.
		resized();

		// Assert

		expect(before).toBe("10px");
		expect(marker.style.top).toBe("250px");
		expect(marker).toBeVisible();
	});
});
