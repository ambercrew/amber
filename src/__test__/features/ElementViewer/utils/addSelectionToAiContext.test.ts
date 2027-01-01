import { notifications } from "@mantine/notifications";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	$isTextNode,
	$setSelection,
	createEditor,
} from "lexical";
import { attachAiPicture } from "../../../../api/aiIntegration/api/aiApi";
import {
	$createImageNode,
	ImageNode,
} from "../../../../components/Editor/plugins/ImagePlugin/ImageNode";
import { snippetPictureReference } from "../../../../features/Ai/utils/snippetPictures";
import { addSelectionToAiContext } from "../../../../features/ElementViewer/utils/addSelectionToAiContext";
import { setupStore } from "../../../../stores/store";

vi.mock(import("../../../../api/aiIntegration/api/aiApi"));
// jsdom can't load an asset to see whether it's an SVG.
vi.mock(import("../../../../utils/svgToPng"), async importOriginal => ({
	...(await importOriginal()),
	svgToPng: vi.fn((src: string) => Promise.resolve(src)),
}));

const SRC = `amber-asset:${"a".repeat(64)}`;
const ATTACHED = "b".repeat(64);

/** "Before", an image and "After" in three paragraphs, selected from "fore" to "Aft". */
function editorWithSelectedImage() {
	const editor = createEditor({
		nodes: [ImageNode],
		onError: error => {
			throw error;
		},
	});
	editor.update(
		() => {
			const before = $createTextNode("Before");
			const image = $createImageNode({
				src: SRC,
				altText: "",
			});
			const after = $createTextNode("After");
			$getRoot().append(
				...[before, image, after].map(node =>
					$createParagraphNode().append(node),
				),
			);
			const selection = before.select(2, 2);
			if (!$isTextNode(after)) return;
			selection.focus.set(after.getKey(), 3, "text");
			$setSelection(selection);
		},
		{ discrete: true },
	);
	return editor;
}

describe("addSelectionToAiContext", () => {
	it("Should attach the image and point the snippet to it when the selection has one", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockResolvedValue(ATTACHED);
		const store = setupStore();
		const editor = editorWithSelectedImage();

		// Act

		const isAdded = await store.dispatch(addSelectionToAiContext(editor));

		// Assert

		const { snippets, pictures, attachingPictures } = store.getState().ai;
		expect(isAdded).toBe(true);
		expect(attachAiPicture).toHaveBeenCalledWith({ src: SRC });
		expect(pictures).toEqual([ATTACHED]);
		expect(snippets.map(({ text }) => text)).toEqual([
			`fore\n${snippetPictureReference(ATTACHED)}\nAft`,
		]);
		expect(attachingPictures).toBe(0);
	});

	it("Should add only the text and say so when the image can't be attached", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockRejectedValue(new Error("Unreadable"));
		const show = vi.spyOn(notifications, "show");
		const store = setupStore();
		const editor = editorWithSelectedImage();

		// Act

		await store.dispatch(addSelectionToAiContext(editor));

		// Assert

		expect(store.getState().ai.pictures).toEqual([]);
		expect(store.getState().ai.snippets[0].text).toBe(
			"fore\n[A picture that isn't attached]\nAft",
		);
		expect(show).toHaveBeenCalledOnce();
	});
});
