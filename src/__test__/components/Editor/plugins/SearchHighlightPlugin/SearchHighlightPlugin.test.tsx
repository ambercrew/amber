import { ANSWER_HIDDEN_ATTRIBUTE } from "../../../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import { markdownToLexicalJson } from "../../../../../components/Editor/lexicalJsonConversion";
import { act } from "@testing-library/react";
import { createDOMRange } from "@lexical/selection";
import { describe, expect, it, vi } from "vitest";
import Editor from "../../../../../components/Editor/Editor";
import { ClozeSyntaxPlugin } from "../../../../../components/Editor/plugins/ClozePlugin/ClozeSyntaxPlugin";
import SearchHighlightPlugin from "../../../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightPlugin";
import { SearchHighlightRegistry } from "../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SearchHighlightRegistryContext } from "../../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistryContext";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

vi.mock(import("@lexical/selection"), async importOriginal => ({
	...(await importOriginal()),
	createDOMRange: vi.fn(),
}));

const CONTENT = JSON.stringify({
	root: {
		type: "root",
		version: 1,
		direction: null,
		format: "",
		indent: 0,
		children: [
			{
				type: "paragraph",
				version: 1,
				direction: null,
				format: "",
				indent: 0,
				textFormat: 0,
				textStyle: "",
				children: [
					{
						type: "text",
						version: 1,
						text: "a cat and a cat",
						format: 0,
						style: "",
						mode: "normal",
						detail: 0,
					},
				],
			},
		],
	},
});

const CLOZE_CONTENT = CONTENT.replace("a cat and a cat", "a {{cat}} and a cat");

describe("SearchHighlightPlugin", () => {
	let searchHighlightRegistry: SearchHighlightRegistry;

	beforeEach(() => {
		searchHighlightRegistry = new SearchHighlightRegistry();
	});

	it("Should report every match in the text when its ranges can't be placed in the DOM yet", async () => {
		// Arrange

		vi.mocked(createDOMRange).mockReturnValue(null);
		const onMatches = vi.fn();

		// Act

		renderWithProviders(
			<SearchHighlightRegistryContext value={searchHighlightRegistry}>
				<Editor initialContent={CONTENT}>
					<SearchHighlightPlugin
						editorKey="split"
						query="cat"
						caseSensitive={false}
						currentMatchLocalIndex={null}
						onMatches={onMatches}
					/>
				</Editor>
			</SearchHighlightRegistryContext>,
		);
		await act(async () => {});

		// Assert

		expect(onMatches).toHaveBeenLastCalledWith("split", 2);
	});

	it("Should count the matches when the text holds a cloze", async () => {
		// Arrange

		vi.mocked(createDOMRange).mockReturnValue(null);
		const onMatches = vi.fn();

		// Act

		renderWithProviders(
			<SearchHighlightRegistryContext value={searchHighlightRegistry}>
				<Editor initialContent={CLOZE_CONTENT}>
					<ClozeSyntaxPlugin answerHidden={false} />
					<SearchHighlightPlugin
						editorKey="split"
						query="cat"
						caseSensitive={false}
						currentMatchLocalIndex={null}
						onMatches={onMatches}
					/>
				</Editor>
			</SearchHighlightRegistryContext>,
		);
		await act(async () => {});

		// Assert

		expect(onMatches).toHaveBeenLastCalledWith("split", 2);
	});

	it("Should highlight the current match's own range when an earlier match has no DOM range", async () => {
		// Arrange

		const secondRange = document.createRange();
		vi.mocked(createDOMRange)
			.mockReset()
			.mockReturnValueOnce(null)
			.mockReturnValue(secondRange);

		// Act

		renderWithProviders(
			<SearchHighlightRegistryContext value={searchHighlightRegistry}>
				<Editor initialContent={CONTENT}>
					<SearchHighlightPlugin
						editorKey="split"
						query="cat"
						caseSensitive={false}
						currentMatchLocalIndex={1}
						onMatches={vi.fn()}
					/>
				</Editor>
			</SearchHighlightRegistryContext>,
		);
		await act(async () => {});

		// Assert

		expect(searchHighlightRegistry.getCurrentRange()).toBe(secondRange);
		expect(searchHighlightRegistry.getRanges("split")).toEqual([
			null,
			secondRange,
		]);
	});

	it.each([
		{ query: "city", found: ["city"] },
		{ query: "CI", found: ["ci"] },
		{ query: "town", found: ["town"] },
		{ query: "Paris", found: [] },
		{ query: "atown", found: [] },
	])(
		"Should highlight $found when '$query' is searched while the clozes are asked",
		async ({ query, found }) => {
			// Arrange

			const onMatches = vi.fn();
			const content = markdownToLexicalJson(
				"In {{Paris::the city}} a{{Rome::town}}",
			);

			// Act

			renderWithProviders(
				<SearchHighlightRegistryContext value={searchHighlightRegistry}>
					<div {...{ [ANSWER_HIDDEN_ATTRIBUTE]: true }}>
						<Editor initialContent={content}>
							<ClozeSyntaxPlugin answerHidden />
							<SearchHighlightPlugin
								editorKey="split"
								query={query}
								caseSensitive={false}
								currentMatchLocalIndex={null}
								onMatches={onMatches}
							/>
						</Editor>
					</div>
				</SearchHighlightRegistryContext>,
			);
			await act(async () => {});

			// Assert

			const ranges = searchHighlightRegistry.getRanges("split") ?? [];
			expect(onMatches).toHaveBeenLastCalledWith("split", found.length);
			expect(ranges.map(range => range?.toString())).toEqual(found);
		},
	);
});
