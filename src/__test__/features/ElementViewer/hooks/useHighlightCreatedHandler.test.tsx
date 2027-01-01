import { createEditor } from "lexical";
import { findClozes } from "../../../../components/Editor/plugins/ClozePlugin/clozeSyntax";
import { useHighlightCreatedHandler } from "../../../../features/ElementViewer/hooks/useHighlightCreatedHandler";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import {
	createCardAction,
	createExtractAction,
} from "../../../../stores/elements/elementsActions";
import { CreateCardDto } from "../../../../types/elements/createCardDto";
import { ElementId } from "../../../../types/elements/elementId";
import { HighlightCreatedPayload } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { type SerializedLexicalNodeTree } from "../../../../components/Editor/lexicalJsonConversion";

vi.mock(import("../../../../stores/elements/elementsActions"));

function clozeTextOf({ content }: CreateCardDto) {
	if (content.type !== "cloze") throw new Error("Expected a cloze");
	expect(content.extra).toBeNull();
	return parseRoot(content.text);
}

const ELEMENT_ID: ElementId = { type: "learningAsset", id: "learningAsset-1" };
function HookWrapper({
	capture,
}: {
	capture: (handler: (payload: HighlightCreatedPayload) => void) => void;
}) {
	capture(useHighlightCreatedHandler(ELEMENT_ID));
	return null;
}

function renderHandler() {
	vi.mocked(createCardAction).mockReturnValue(() => Promise.resolve(true));
	vi.mocked(createExtractAction).mockReturnValue(() => Promise.resolve(true));

	let handleHighlightCreated!: (payload: HighlightCreatedPayload) => void;
	renderWithProviders(
		<HookWrapper capture={handler => (handleHighlightCreated = handler)} />,
	);
	// The editor calls it inside the update that makes the highlight.
	const editor = createEditor();
	return (payload: HighlightCreatedPayload) =>
		editor.update(() => handleHighlightCreated(payload), {
			discrete: true,
		});
}

// Serialized-node fixture builders, standing in for what
// `$generateJSONFromSelectedNodes` would produce from the live editor.
function text(value: string): SerializedLexicalNodeTree {
	return { type: "text", version: 1, text: value };
}
function paragraph(
	children: SerializedLexicalNodeTree[],
): SerializedLexicalNodeTree {
	return { type: "paragraph", version: 1, children };
}
function highlight(
	id: string,
	color: string,
	children: SerializedLexicalNodeTree[],
): SerializedLexicalNodeTree {
	return { type: "highlight", version: 1, ids: [id], color, children };
}
function occludedImage(): SerializedLexicalNodeTree {
	return {
		type: "image",
		version: 1,
		src: "amber-asset:image",
		altText: "Heart",
		occlusionId: "occlusion-1",
		occlusionTarget: { targetKey: "a", revealed: false },
	};
}
function clozeHidden(hiddenText: string): SerializedLexicalNodeTree {
	return { type: "cloze-hidden", version: 1, text: "[...]", hiddenText };
}

// Helpers over the saved editor-state JSON, the simplest way to check the real strip
// and cloze logic ran on real Lexical nodes.
function parseRoot(json: string): SerializedLexicalNodeTree {
	return (JSON.parse(json) as { root: SerializedLexicalNodeTree }).root;
}
function collectText(node: SerializedLexicalNodeTree): string {
	if (typeof node.text === "string") return node.text;
	return (node.children ?? []).map(collectText).join("");
}
function collectByType(
	node: SerializedLexicalNodeTree,
	type: string,
	out: SerializedLexicalNodeTree[] = [],
): SerializedLexicalNodeTree[] {
	if (node.type === type) out.push(node);
	(node.children ?? []).forEach(child => collectByType(child, type, out));
	return out;
}

describe("useHighlightCreatedHandler", () => {
	it("Should avoid creating another element when linking a selection to a saved collection", () => {
		// Arrange
		const handleHighlightCreated = renderHandler();

		// Act
		handleHighlightCreated({
			id: "saved-extract",
			existingElement: true,
			selectionNodes: [paragraph([text("Passage")])],
			fullNodes: [],
			color: "yellow",
			endBlockIndex: 0,
		});

		// Assert
		expect(createExtractAction).not.toHaveBeenCalled();
		expect(createCardAction).not.toHaveBeenCalled();
	});

	it("Should create a cloze card of the whole text hiding the highlighted part when color is blue", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();
		const fullNodes = [
			paragraph([
				text("A "),
				highlight("other-id", "yellow", [text("Old")]),
				text(" B "),
				highlight("new-id", "blue", [text("New Text")]),
				text(" C"),
			]),
		];

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes: [text("New Text")],
			fullNodes,
			color: "blue",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createCardAction).mock.calls[0][0];
		expect(dto.id).toBe("new-id");
		expect(dto.meta).toEqual({
			name: null,
			parent: ELEMENT_ID,
			origin: { type: "inherited" },
		});

		const textRoot = clozeTextOf(dto);
		expect(collectText(textRoot)).toBe("A Old B {{New Text}} C");
		expect(collectByType(textRoot, "highlight")).toHaveLength(0);
		expect(collectByType(textRoot, "cloze-hidden")).toHaveLength(0);
	});

	it("Should create an extract stripped of other highlights when color is not blue", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes: [
				paragraph([
					highlight("other-id", "yellow", [text("Nested")]),
					text(" Rest"),
				]),
			],
			fullNodes: [paragraph([text("irrelevant")])],
			color: "yellow",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createExtractAction).mock.calls[0][0];
		expect(dto.id).toBe("new-id");
		expect(dto.meta).toEqual({
			name: null,
			parent: ELEMENT_ID,
			origin: { type: "inherited" },
		});
		expect(collectText(parseRoot(dto.content))).toBe("Nested Rest");
		expect(createCardAction).not.toHaveBeenCalled();
	});

	it("Should escape braces and :: so the highlighted part stays one cloze when they're written in it", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();
		const fullNodes = [
			paragraph([
				text("Use {{name}} and "),
				highlight("new-id", "blue", [text("{{Vec::std}}")]),
			]),
		];

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes: [text("{{Vec::std}}")],
			fullNodes,
			color: "blue",
			endBlockIndex: 0,
		});

		// Assert

		const written = collectText(
			clozeTextOf(vi.mocked(createCardAction).mock.calls[0][0]),
		);
		expect(written).toBe(
			String.raw`Use \{\{name\}\} and {{\{\{Vec\:\:std\}\}}}`,
		);
		expect(
			findClozes(written).map(match =>
				written.slice(match.answerStart, match.answerEnd),
			),
		).toEqual([String.raw`\{\{Vec\:\:std\}\}`]);
	});

	it.each([
		[
			"its braces",
			"style={{ a: ",
			"1",
			" }}",
			String.raw`style=\{\{ a: {{1}} \}\}`,
		],
		[
			"an interpolation before it",
			"$" + "{name}",
			"suffix",
			"`",
			"$" + "{name}{{suffix}}`",
		],
		["a brace beside it", "{", "a", "}", String.raw`\{{{a}}\}`],
		[
			"backslashes",
			String.raw`"\\d" + `,
			"a",
			"",
			String.raw`"\\\d" + {{a}}`,
		],
	])(
		"Should keep the code's own syntax as text when a cloze is made in a code block with %s",
		(_, before, answer, after, expected) => {
			// Arrange

			const handleHighlightCreated = renderHandler();
			const code = [
				text(before),
				highlight("new-id", "blue", [text(answer)]),
				...(after ? [text(after)] : []),
			];

			// Act

			handleHighlightCreated({
				id: "new-id",
				selectionNodes: [text(answer)],
				fullNodes: [{ type: "code", version: 1, children: code }],
				color: "blue",
				endBlockIndex: 0,
			});

			// Assert

			const written = collectText(
				clozeTextOf(vi.mocked(createCardAction).mock.calls[0][0]),
			);
			expect(written).toBe(expected);
			expect(
				findClozes(written, true).map(match =>
					written.slice(match.answerStart, match.answerEnd),
				),
			).toEqual([answer]);
		},
	);

	it("Should strip every other highlight from the cloze's text when there is more than one", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();
		const fullNodes = [
			paragraph([
				highlight("other-id-1", "yellow", [text("First")]),
				text(" "),
				highlight("other-id-2", "yellow", [text("Second")]),
				text(" "),
				highlight("new-id", "blue", [text("New Text")]),
				text(" "),
				highlight("other-id-3", "blue", [text("Third")]),
			]),
		];
		const selectionNodes = [
			paragraph([
				highlight("other-id-4", "yellow", [text("Old")]),
				text(" New Text"),
			]),
		];

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes,
			fullNodes,
			color: "blue",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createCardAction).mock.calls[0][0];
		expect(dto.meta).toEqual({
			name: null,
			parent: ELEMENT_ID,
			origin: { type: "inherited" },
		});

		const textRoot = clozeTextOf(dto);
		expect(collectText(textRoot)).toBe("First Second {{New Text}} Third");
		expect(collectByType(textRoot, "highlight")).toHaveLength(0);
		expect(collectByType(textRoot, "cloze-hidden")).toHaveLength(0);
	});

	it("Should unwrap a pre-existing cloze-hidden marker from the text when creating a new cloze card", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();
		const fullNodes = [
			paragraph([
				clozeHidden("Old Cloze"),
				text(" "),
				highlight("new-id", "blue", [text("New Text")]),
			]),
		];
		const selectionNodes = [
			paragraph([
				text("Before "),
				clozeHidden("Old Cloze"),
				text(" New Text"),
			]),
		];

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes,
			fullNodes,
			color: "blue",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createCardAction).mock.calls[0][0];
		expect(dto.meta).toEqual({
			name: null,
			parent: ELEMENT_ID,
			origin: { type: "inherited" },
		});

		const textRoot = clozeTextOf(dto);
		expect(collectText(textRoot)).toBe("Old Cloze {{New Text}}");
		expect(collectByType(textRoot, "cloze-hidden")).toHaveLength(0);
	});

	it("Should unwrap a pre-existing cloze-hidden marker from the extract content when creating a new extract", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes: [
				paragraph([
					text("Before "),
					clozeHidden("Old Cloze"),
					text(" Rest"),
				]),
			],
			fullNodes: [paragraph([text("irrelevant")])],
			color: "yellow",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createExtractAction).mock.calls[0][0];
		expect(dto.meta).toEqual({
			name: null,
			parent: ELEMENT_ID,
			origin: { type: "inherited" },
		});
		expect(collectText(parseRoot(dto.content))).toBe(
			"Before Old Cloze Rest",
		);
	});

	it("Should strip every other highlight from the extract content when there is more than one", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes: [
				paragraph([
					highlight("other-id-1", "yellow", [text("First")]),
					text(" Middle "),
					highlight("other-id-2", "blue", [text("Second")]),
				]),
			],
			fullNodes: [paragraph([text("irrelevant")])],
			color: "yellow",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createExtractAction).mock.calls[0][0];
		expect(dto.meta).toEqual({
			name: null,
			parent: ELEMENT_ID,
			origin: { type: "inherited" },
		});
		expect(collectText(parseRoot(dto.content))).toBe("First Middle Second");
	});

	it("Should detach images from their occlusion when creating an extract", () => {
		// Arrange

		const handleHighlightCreated = renderHandler();

		// Act

		handleHighlightCreated({
			id: "new-id",
			selectionNodes: [paragraph([text("Heart "), occludedImage()])],
			fullNodes: [paragraph([text("irrelevant")])],
			color: "yellow",
			endBlockIndex: 0,
		});

		// Assert

		const dto = vi.mocked(createExtractAction).mock.calls[0][0];
		const [image] = collectByType(parseRoot(dto.content), "image");
		expect(image).toMatchObject({ src: "amber-asset:image" });
		expect(image.occlusionId).toBeUndefined();
		expect(image.occlusionTarget).toBeUndefined();
	});
});
