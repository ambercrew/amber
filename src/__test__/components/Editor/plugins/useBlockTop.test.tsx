import { act, render } from "@testing-library/react";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical";
import { useBlockTop } from "../../../../components/Editor/plugins/useBlockTop";

function Marker() {
	return <output>{useBlockTop(0)}</output>;
}

describe("useBlockTop", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("Should have rendered the block's new top before the layout paints when the editor resizes", async () => {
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
		const { container } = render(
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
				<Marker />
			</LexicalComposer>,
		);
		await act(async () => {
			await new Promise(resolve => requestAnimationFrame(resolve));
		});
		const marker = container.querySelector("output")!;
		const before = marker.textContent;

		// Act

		blockTop = 250;
		// Outside `act`, which would render it whether or not the hook does so at once.
		resized();

		// Assert

		expect(before).toBe("10");
		expect(marker).toHaveTextContent("250");
	});
});
