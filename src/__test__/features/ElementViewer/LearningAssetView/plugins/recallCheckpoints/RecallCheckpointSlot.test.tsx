import { act, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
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
vi.mock(import("@mantine/hooks"), async importOriginal => ({
	...(await importOriginal()),
	useElementSize: vi.fn(),
}));

const SECTION: RecallSectionDto = {
	key: "key" as SectionKey,
	heading: "Heading",
	start: { split: 0, block: 0 },
	end: { split: 0, block: 0 },
};

const measuredHeight = (height: number) =>
	vi
		.mocked(useElementSize)
		.mockReturnValue({ ref: () => undefined, width: 100, height });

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
	it("Should show the card only once the text has room for it when its height is measured", async () => {
		// Arrange

		measuredHeight(0);
		const { rerender } = render(slot(), { wrapper: MantineProvider });
		await act(async () => {
			await new Promise(resolve => requestAnimationFrame(resolve));
		});
		const visibleWithoutRoom =
			getComputedStyle(screen.getByText("Card")).visibility !== "hidden";

		// Act

		measuredHeight(120);
		rerender(slot());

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
