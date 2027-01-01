import { act, screen } from "@testing-library/react";
import {
	$createRangeSelection,
	$getRoot,
	$setSelection,
	getNearestEditorFromDOMNode,
	LexicalNode,
} from "lexical";
import {
	lexicalJsonToText,
	markdownToLexicalJson,
} from "../../../../components/Editor/lexicalJsonConversion";
import { ANSWER_HIDDEN_ATTRIBUTE } from "../../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import { unescapeCloze } from "../../../../components/Editor/plugins/ClozePlugin/clozeSyntax";
import { ClozeSyntaxPlugin } from "../../../../components/Editor/plugins/ClozePlugin/ClozeSyntaxPlugin";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import ElementEditor from "../../../../features/ElementViewer/components/ElementEditor";
import { useHighlightCreatedHandler } from "../../../../features/ElementViewer/hooks/useHighlightCreatedHandler";
import { CLOZE_COLOR } from "../../../../features/ElementViewer/utils/highlightColors";
import { createCardAction } from "../../../../stores/elements/elementsActions";
import { ElementId } from "../../../../types/elements/elementId";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../stores/elements/elementsActions"));
vi.mock("../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

const SOURCE: ElementId = { type: "card", id: "card-1" };

function ClozeText({ content, asked }: { content: string; asked: boolean }) {
	return (
		<div {...{ [ANSWER_HIDDEN_ATTRIBUTE]: asked || undefined }}>
			<ElementEditor
				initialContent={content}
				buttons={[]}
				onChange={() => Promise.resolve()}
				onHighlightCreated={useHighlightCreatedHandler(SOURCE)}>
				<ClozeSyntaxPlugin answerHidden={asked} />
			</ElementEditor>
		</div>
	);
}

/** Makes a cloze of `selected` in a cloze card reading `markdown`, giving the new card's text, `null` when none was
 * made, and whether the source kept its text and got a highlight. */
async function clozeIn(markdown: string, selected: string, asked = false) {
	vi.mocked(createCardAction).mockReturnValue(() => Promise.resolve(true));
	const content = markdownToLexicalJson(markdown);
	renderWithProviders(<ClozeText content={content} asked={asked} />);
	await act(async () => {});
	const editor = getNearestEditorFromDOMNode(
		screen.getByLabelText("Rich text editor"),
	)!;
	const source = () => editor.read(() => $getRoot().getTextContent());
	const before = source();
	await act(async () => {
		editor.update(() => {
			const node: LexicalNode = $getRoot()
				.getAllTextNodes()
				.find(node => node.getTextContent().includes(selected))!;
			const start = node.getTextContent().indexOf(selected);
			const selection = $createRangeSelection();
			selection.anchor.set(node.getKey(), start, "text");
			selection.focus.set(node.getKey(), start + selected.length, "text");
			$setSelection(selection);
		});
	});
	await act(async () => {
		editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, CLOZE_COLOR);
	});
	const card = vi.mocked(createCardAction).mock.lastCall?.[0].content;
	return {
		made: card?.type === "cloze" ? lexicalJsonToText(card.text) : null,
		sourceKept: source() === before,
		highlighted: JSON.stringify(editor.getEditorState()).includes(
			'"highlight"',
		),
	};
}

describe("Cloze from a cloze card", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it.each([
		[
			"plain text",
			"Paris is in {{France}}",
			"Paris",
			"{{Paris}} is in France",
		],
		[
			"text beside clozes with a hint and an Anki number",
			"Paris is in {{France::country}}, {{c1::Europe::continent}}",
			"Paris",
			"{{Paris}} is in France, Europe",
		],
		[
			"a cloze's own answer",
			"{{Paris}} is in {{France}}",
			"Paris",
			"{{Paris}} is in France",
		],
		[
			"part of an answer",
			"In {{Paris, France}}",
			"France",
			"In Paris, {{France}}",
		],
		[
			"text beside escaped braces",
			String.raw`Paris uses \\{\\{name\\}\\} in {{France}}`,
			"Paris",
			String.raw`{{Paris}} uses \{\{name\}\} in France`,
		],
		[
			"text beside escaped braces that are partly bold",
			String.raw`Paris uses \\{**\\{name\\}**\\} in {{France}}`,
			"Paris",
			String.raw`{{Paris}} uses \{\{name\}\} in France`,
		],
	])(
		"Should hide only the selection and unwrap the other clozes when it's %s",
		async (_, markdown, selected, expected) => {
			// Arrange & Act

			const actual = await clozeIn(markdown, selected);

			// Assert

			expect(actual).toEqual({
				made: expected,
				sourceKept: true,
				highlighted: true,
			});
		},
	);

	it("Should keep a code block's escaped braces and leave its clozes as their answers when it holds both", async () => {
		// Arrange & Act

		const { made } = await clozeIn(
			String.raw`Paris

~~~js
\{\{ user }} = {{name::hint}}
~~~`,
			"Paris",
		);

		// Assert

		expect(unescapeCloze(made!)).toBe("{{Paris}}\n\n{{ user }} = name");
	});

	it("Should make no card or highlight when only a hint is selected", async () => {
		// Arrange & Act

		const actual = await clozeIn(
			"Paris is in {{France::country}}",
			"country",
		);

		// Assert

		expect(actual).toEqual({
			made: null,
			sourceKept: true,
			highlighted: false,
		});
	});

	it("Should unwrap the hidden clozes when the source card is being asked", async () => {
		// Arrange & Act

		const { made } = await clozeIn(
			"Paris is in {{France::country}}",
			"Paris",
			true,
		);

		// Assert

		expect(made).toBe("{{Paris}} is in France");
	});

	it("Should drop an equation in a hint but keep one in an answer when they're unwrapped", async () => {
		// Arrange & Act

		const { made } = await clozeIn(
			"Paris {{is $x$::see $y$}} now",
			"Paris",
		);

		// Assert

		expect(made).toContain("x");
		expect(made).not.toContain("y");
		expect(made).toMatch(/^\{\{Paris\}\} is .* now$/);
	});
});
