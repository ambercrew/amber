import { render } from "@testing-library/react";
import { SearchHighlightRegistry } from "../../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SearchHighlightRegistryContext } from "../../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistryContext";
import {
	ReaderCore,
	ReaderCoreContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import { searchPlugin } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/search";
import { PluginParts } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/PluginHost";

function overlay(registry: SearchHighlightRegistry, textBlurred: boolean) {
	return (
		<SearchHighlightRegistryContext value={registry}>
			<ReaderCoreContext value={{ textBlurred } as ReaderCore}>
				<PluginParts plugins={[searchPlugin]} part="Overlay" />
			</ReaderCoreContext>
		</SearchHighlightRegistryContext>
	);
}

describe("SearchOverlay", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("Should blur the matches' boxes only while the text is blurred when a recall is written", () => {
		// Arrange

		const text = document.createElement("p");
		text.textContent = "needle";
		document.body.append(text);
		const range = document.createRange();
		range.selectNodeContents(text);
		// jsdom has no layout, so the range reports a fixed rect.
		range.getClientRects = () =>
			[
				{ top: 10, left: 10, right: 60, bottom: 20 },
			] as unknown as DOMRectList;
		const registry = new SearchHighlightRegistry();
		registry.setAll("0", [range]);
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
	});
});
