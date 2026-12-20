import { render } from "@testing-library/react";
import { SearchHighlightRegistry } from "../../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import {
	ReaderCore,
	ReaderCoreContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import { CollectContext } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/collectContext";
import CollectOverlay from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/CollectOverlay";

function overlay(registry: SearchHighlightRegistry, textBlurred: boolean) {
	return (
		<ReaderCoreContext value={{ textBlurred } as ReaderCore}>
			<CollectContext
				value={{ ranges: registry, registerEditor: () => () => {} }}>
				<CollectOverlay />
			</CollectContext>
		</ReaderCoreContext>
	);
}

describe("CollectOverlay", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("Should blur the pieces' boxes only while the text is blurred when a recall is written", () => {
		// Arrange

		const text = document.createElement("p");
		text.textContent = "collected";
		document.body.append(text);
		const range = document.createRange();
		range.selectNodeContents(text);
		// jsdom has no layout, so the range reports a fixed rect.
		range.getClientRects = () =>
			[
				{ top: 10, left: 10, right: 60, bottom: 20 },
			] as unknown as DOMRectList;
		const registry = new SearchHighlightRegistry();
		registry.setAll("collect-0", [range]);
		const { container, rerender } = render(overlay(registry, false));
		const box = container.querySelector<HTMLElement>(
			"[aria-hidden] > div",
		)!;
		const before = box.style.filter;

		// Act

		rerender(overlay(registry, true));
		const during = box.style.filter;
		rerender(overlay(registry, false));

		// Assert

		expect(before).toBe("");
		expect(during).toContain("blur");
		expect(box.style.filter).toBe("");
		expect(box.style.top).toBe("10px");
	});
});
