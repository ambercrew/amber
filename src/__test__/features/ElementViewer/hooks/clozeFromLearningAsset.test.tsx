import { act, screen } from "@testing-library/react";
import {
	$createRangeSelection,
	$getRoot,
	$setSelection,
	getNearestEditorFromDOMNode,
	type PointType,
} from "lexical";
import {
	lexicalJsonToText,
	markdownToLexicalJson,
} from "../../../../components/Editor/lexicalJsonConversion";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import ElementEditor from "../../../../features/ElementViewer/components/ElementEditor";
import { useHighlightCreatedHandler } from "../../../../features/ElementViewer/hooks/useHighlightCreatedHandler";
import {
	CLOZE_COLOR,
	EXTRACT_COLOR,
} from "../../../../features/ElementViewer/utils/highlightColors";
import {
	createCardAction,
	createExtractAction,
	existsInTree,
} from "../../../../stores/elements/elementsActions";
import { ElementId } from "../../../../types/elements/elementId";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../stores/elements/elementsActions"));
vi.mock("../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

function Source({ source, content }: { source: ElementId; content: string }) {
	return (
		<ElementEditor
			initialContent={content}
			buttons={[]}
			onChange={() => Promise.resolve()}
			onHighlightCreated={useHighlightCreatedHandler(source)}
		/>
	);
}

/** Selects from the start of `from` to the end of `to`, then highlights that in `color`. */
async function highlight(from: string, to: string, color: string) {
	const editor = getNearestEditorFromDOMNode(
		screen.getByLabelText("Rich text editor"),
	)!;
	await act(async () => {
		editor.update(() => {
			const place = (point: PointType, text: string, end: boolean) => {
				const node = $getRoot()
					.getAllTextNodes()
					.find(node => node.getTextContent().includes(text))!;
				point.set(
					node.getKey(),
					node.getTextContent().indexOf(text) +
						(end ? text.length : 0),
					"text",
				);
			};
			const selection = $createRangeSelection();
			place(selection.anchor, from, false);
			place(selection.focus, to, true);
			$setSelection(selection);
		});
	});
	await act(async () => {
		editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, color);
	});
}

/** The text of the cloze made of `selected`, or from there to the end of `selectedTo`, once each of `extracts` was made, by its first and last words. */
async function clozeIn(
	type: "learningAsset" | "extract",
	markdown: string,
	selected: string,
	extracts: [string, string][] = [],
	selectedTo = selected,
) {
	vi.mocked(createCardAction).mockReturnValue(() => Promise.resolve(true));
	vi.mocked(createExtractAction).mockReturnValue(() => Promise.resolve(true));
	renderWithProviders(
		<Source
			source={{ type, id: "source" }}
			content={markdownToLexicalJson(markdown)}
		/>,
	);
	await act(async () => {});
	for (const [from, to] of extracts) await highlight(from, to, EXTRACT_COLOR);
	await highlight(selected, selectedTo, CLOZE_COLOR);
	const card = vi.mocked(createCardAction).mock.lastCall![0].content;
	if (card.type !== "cloze") throw new Error("Expected a cloze");
	return lexicalJsonToText(card.text);
}

const TEXT = "Alpha one two.\n\nBeta three four five.\n\nGamma six seven.";

describe("Cloze from a learning asset", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("Should keep only the paragraph when no extract is around the selection", async () => {
		// Act

		const actual = await clozeIn("learningAsset", TEXT, "three");

		// Assert

		expect(actual).toBe("Beta {{three}} four five.");
	});

	it("Should keep the whole list when the selection is in one of its items", async () => {
		// Act

		const actual = await clozeIn(
			"learningAsset",
			"Before.\n\n- first item\n- second item\n\nAfter.",
			"second",
		);

		// Assert

		expect(actual.split(/\n+/)).toEqual(["first item", "{{second}} item"]);
	});

	it.each<[string, [string, string][], string[]]>([
		["part of the paragraph", [["three", "four"]], ["{{three}} four"]],
		[
			"several paragraphs",
			[["two", "six"]],
			["two.", "Beta {{three}} four five.", "Gamma six"],
		],
		[
			"the selection within another extract",
			[
				["one", "seven"],
				["Beta", "four"],
			],
			["Beta {{three}} four"],
		],
	])(
		"Should keep the extract's highlight when it covers %s",
		async (_case, extracts, expected) => {
			// Act

			const actual = await clozeIn(
				"learningAsset",
				TEXT,
				"three",
				extracts,
			);

			// Assert

			expect(actual.split(/\n+/)).toEqual(expected);
		},
	);

	it.each<[string, [string, string]]>([
		["all of the extract's highlight", ["three", "three"]],
		["outside the extract's highlight", ["four", "five"]],
	])(
		"Should keep the paragraph when the selection is %s",
		async (_case, extract) => {
			// Act

			const actual = await clozeIn("learningAsset", TEXT, "three", [
				extract,
			]);

			// Assert

			expect(actual).toBe("Beta {{three}} four five.");
		},
	);

	it.each<[string, string, string]>([
		[
			"all of its paragraph",
			"Beta three four five.",
			"{{Beta three four five.}}",
		],
		[
			"all but its paragraph's full stop",
			"Beta three four five",
			"{{Beta three four five}}.",
		],
	])(
		"Should keep the paragraphs beside it when the selection is %s",
		async (_case, selected, hidden) => {
			// Act

			const actual = await clozeIn(
				"learningAsset",
				`Zero.\n\n${TEXT}\n\nLast.`,
				selected,
			);

			// Assert

			expect(actual.split(/\n+/)).toEqual([
				"Alpha one two.",
				hidden,
				"Gamma six seven.",
			]);
		},
	);

	it.each<[string, [string, string][], string[], string[]]>([
		[
			"the whole table when no extract is around the selection",
			[],
			["Head", "cell {{three}} four", "other"],
			["Intro", "Out"],
		],
		[
			"the extract's highlight when that is in the same cell",
			[["three", "four"]],
			["{{three}} four"],
			["cell", "Head", "other", "Intro", "Out"],
		],
	])("Should keep %s in a table", async (_case, extracts, kept, left) => {
		// Act

		const actual = await clozeIn(
			"learningAsset",
			"Intro.\n\n| Head | Side |\n| --- | --- |\n| cell three four | other |\n\nOut.",
			"three",
			extracts,
		);

		// Assert

		for (const text of kept) expect(actual).toContain(text);
		for (const text of left) expect(actual).not.toContain(text);
	});

	it.each([
		["on one of its lines", "three", "three", "{{three}} four"],
		["over a line break", "three", "five", "{{three four\nfive}} six"],
	])(
		"Should keep every line of the extract's highlight when the selection is %s",
		async (_case, from, to, hidden) => {
			// Act

			const actual = await clozeIn(
				"learningAsset",
				"zero one two  \nthree four  \nfive six seven",
				from,
				[["one", "six"]],
				to,
			);

			// Assert

			expect(actual.replace(/\}\}\n\{\{/g, "\n")).toContain(hidden);
			expect(actual).toMatch(/^one two\n/);
			expect(actual).toMatch(/six$/);
		},
	);

	it("Should keep the highlight with the least text when extracts overlap", async () => {
		// Act

		const actual = await clozeIn(
			"learningAsset",
			"Alpha beta gamma delta three **h** i **j** k end.",
			"three",
			[
				["Alpha", "three"],
				["three", "k"],
			],
		);

		// Assert

		expect(actual).toBe("{{three}} h i j k");
	});

	it.each([
		["under the extract its text came from", true, "three", "extract"],
		[
			"under the source when that extract is gone",
			false,
			"three",
			"source",
		],
		[
			"under the source when its text is the paragraph",
			true,
			"six",
			"source",
		],
	])(
		"Should put the card %s",
		async (_case, extractExists, selected, parent) => {
			// Arrange

			vi.mocked(existsInTree).mockReturnValue(extractExists);

			// Act

			await clozeIn("learningAsset", TEXT, selected, [["Beta", "four"]]);

			// Assert

			const source = { type: "learningAsset", id: "source" };
			const extractId =
				vi.mocked(createExtractAction).mock.lastCall![0].id;
			const { meta } = vi.mocked(createCardAction).mock.lastCall![0];
			expect(meta).toEqual(
				parent === "extract"
					? {
							name: null,
							parent: { type: "extract", id: extractId },
							origin: { type: "inheritedFrom", element: source },
						}
					: {
							name: null,
							parent: source,
							origin: { type: "inherited" },
						},
			);
		},
	);

	it("Should keep the whole text when the source is an extract", async () => {
		// Act

		const actual = await clozeIn("extract", TEXT, "three");

		// Assert

		expect(actual.split(/\n+/)).toEqual([
			"Alpha one two.",
			"Beta {{three}} four five.",
			"Gamma six seven.",
		]);
	});
});
