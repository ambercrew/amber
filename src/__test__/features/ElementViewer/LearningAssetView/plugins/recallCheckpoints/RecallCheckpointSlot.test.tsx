import { act, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical";
import {
	RecallSectionDto,
	SectionKey,
} from "../../../../../../api/recall/dto/recallSectionDto";
import RecallCheckpointSlot from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/RecallCheckpointSlot";

vi.mock(
	"../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/RecallCheckpointCard",
	() => ({ default: () => <div>Card</div> }),
);
const SECTION: RecallSectionDto = {
	key: "key" as SectionKey,
	heading: "Heading",
	start: { split: 0, block: 0 },
	end: { split: 0, block: 0 },
};

const nextFrame = () =>
	act(async () => {
		await new Promise(resolve => requestAnimationFrame(resolve));
	});

const slot = () => (
	<LexicalComposer
		initialConfig={{
			namespace: "test",
			onError: error => {
				throw error;
			},
			editorState: () => {
				$getRoot().append(
					$createParagraphNode().append($createTextNode("Section")),
				);
			},
		}}>
		<RichTextPlugin
			contentEditable={<ContentEditable />}
			ErrorBoundary={LexicalErrorBoundary}
		/>
		<RecallCheckpointSlot section={SECTION} />
	</LexicalComposer>
);

describe("RecallCheckpointSlot", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("Should show the card only once the text has room for it when its height is measured", async () => {
		// Arrange

		const callbacks: (() => void)[] = [];
		vi.stubGlobal(
			"ResizeObserver",
			class {
				constructor(callback: () => void) {
					callbacks.push(callback);
				}
				observe = vi.fn();
				disconnect = vi.fn();
			},
		);
		vi.spyOn(
			HTMLElement.prototype,
			"getBoundingClientRect",
		).mockReturnValue({ top: 0, bottom: 0, height: 120 } as DOMRect);
		render(slot(), { wrapper: MantineProvider });
		await nextFrame();
		const visibleWithoutRoom =
			getComputedStyle(screen.getByText("Card")).visibility !== "hidden";

		// Act

		callbacks.forEach(callback => callback());
		await nextFrame();

		// Assert

		expect(visibleWithoutRoom).toBe(false);
		expect(getComputedStyle(screen.getByText("Card")).visibility).not.toBe(
			"hidden",
		);
		expect(screen.getByText("Section").parentElement).toHaveStyle({
			paddingBottom: "120px",
		});
	});
});
