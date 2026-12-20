import type { LexicalEditor } from "lexical";
import { landOnAnchor } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/anchors/landOnAnchor";

// A root of two top-level blocks, the second a list of three items.
function stack() {
	const root = document.createElement("div");
	root.innerHTML =
		"<p>Intro</p><ol><li>One</li><li>Two</li><li>Three</li></ol>";
	const items = root.querySelectorAll("li");
	return {
		root,
		listScroll: scrollSpy(root.children[1]),
		thirdItem: items[2],
		thirdItemScroll: scrollSpy(items[2]),
	};
}

function scrollSpy(element: Element) {
	const spy = vi.fn();
	element.scrollIntoView = spy;
	return spy;
}

// Stands in for a split's editor that holds `element` as the anchored node.
function editorHolding(element: Element | null): LexicalEditor {
	return {
		read: () => "node-key",
		getElementByKey: () => element,
	} as unknown as LexicalEditor;
}

describe("landOnAnchor", () => {
	it("Should land on the anchored list item when its editor is live", () => {
		// Arrange

		const { root, listScroll, thirdItem, thirdItemScroll } = stack();
		const land = landOnAnchor("note-3", 1, () => editorHolding(thirdItem));

		// Act

		land(root, null);

		// Assert

		expect(thirdItemScroll).toHaveBeenCalled();
		expect(listScroll).not.toHaveBeenCalled();
	});

	it("Should land on the top-level block when the split has no editor", () => {
		// Arrange

		const { root, listScroll } = stack();
		const land = landOnAnchor("note-3", 1, () => undefined);

		// Act

		land(root, null);

		// Assert

		expect(listScroll).toHaveBeenCalled();
	});

	it("Should land on the top-level block when the anchored element isn't in this split", () => {
		// Arrange

		const { root, listScroll } = stack();
		const elsewhere = document.createElement("li");
		const elsewhereScroll = scrollSpy(elsewhere);
		const land = landOnAnchor("note-3", 1, () => editorHolding(elsewhere));

		// Act

		land(root, null);

		// Assert

		expect(listScroll).toHaveBeenCalled();
		expect(elsewhereScroll).not.toHaveBeenCalled();
	});
});
