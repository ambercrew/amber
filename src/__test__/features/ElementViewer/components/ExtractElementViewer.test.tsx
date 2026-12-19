import { act, screen } from "@testing-library/react";
import {
	$selectAll,
	getNearestEditorFromDOMNode,
	LexicalEditor,
} from "lexical";
import { ExtractResponseDto } from "../../../../api/elements/dto/anyElementDto";
import { runReadingCommand } from "../../../../commands/readingCommands";
import { markdownToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { SearchHighlightRegistry } from "../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SearchHighlightRegistryContext } from "../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistryContext";
import { AUTO_SAVE_DELAY_IN_MILLISECONDS } from "../../../../config/constants";
import { COLLECT_SELECTION_COMMAND } from "../../../../features/ElementViewer/collect/collectCommands";
import ExtractElementViewer from "../../../../features/ElementViewer/components/ExtractElementViewer";
import {
	highlightEditsFor,
	loadPendingSourceEdits,
	savePendingSourceEdits,
} from "../../../../features/ElementViewer/utils/pendingSourceEdits";
import { selectCollectedPieces } from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import { CollectedPiece } from "../../../../types/elements/collectedPiece";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(
	"../../../../features/ElementViewer/components/ContentOriginPanel",
	() => ({ default: () => null }),
);
vi.mock("../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

const ELEMENT_ID = { type: "extract" as const, id: "source-1" };
const EXTRACT: ExtractResponseDto = {
	meta: {
		elementId: ELEMENT_ID,
		name: "Extract",
		nameSource: "manual",
		parent: null,
		position: "0",
		tags: [],
		createdAt: "2024-01-01T00:00:00Z",
		modifiedAt: "2024-01-01T00:00:00Z",
		bibliographicalSourceId: null,
		derivedFrom: null,
	},
	content: markdownToLexicalJson("Hello brave world"),
	intervalMultiplier: 1,
};
const PIECE: CollectedPiece = {
	id: "piece-1",
	preview: "brave",
	content: "",
	source: {
		kind: "text",
		seq: 0,
		start: 6,
		end: 11,
		text: "brave",
		before: "Hello ",
		after: " world\n",
	},
};

async function render(onChange: (content: string) => Promise<void>) {
	const { store } = renderWithProviders(
		<SearchHighlightRegistryContext value={new SearchHighlightRegistry()}>
			<ExtractElementViewer
				elementId={ELEMENT_ID}
				extract={EXTRACT}
				buttons={[]}
				onChange={onChange}
			/>
		</SearchHighlightRegistryContext>,
	);
	await act(async () => {});
	const editor = getNearestEditorFromDOMNode(
		screen.getByLabelText("Rich text editor"),
	)!;
	return { store, editor };
}

/** Leaves the source to be highlighted, as making the extract after leaving it does. */
const leavePendingHighlight = () =>
	savePendingSourceEdits(
		ELEMENT_ID.id,
		highlightEditsFor("extract-1", [PIECE]),
	);

const isHighlighted = (editor: LexicalEditor) =>
	JSON.stringify(editor.getEditorState()).includes("extract-1");

const waitForAutoSave = () =>
	act(
		async () =>
			void (await vi.advanceTimersByTimeAsync(
				AUTO_SAVE_DELAY_IN_MILLISECONDS,
			)),
	);

describe("ExtractElementViewer", () => {
	beforeEach(() => {
		localStorage.clear();
		vi.useFakeTimers();
		// jsdom has no layout, so a range has no rects.
		Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	});
	afterEach(() => void vi.useRealTimers());

	it("Should collect the selection when asked to", async () => {
		// Arrange

		const { store, editor } = await render(() => Promise.resolve());

		// Act

		await act(async () => {
			editor.update(() => void $selectAll(), { discrete: true });
			editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
		});

		// Assert

		expect(selectCollectedPieces(store.getState())).toMatchObject([
			{ preview: "Hello brave world", source: { seq: 0 } },
		]);
	});

	it("Should highlight the pieces and stop waiting once saved when their extract was made after leaving", async () => {
		// Arrange

		leavePendingHighlight();
		const onChange = vi.fn((_content: string) => Promise.resolve());

		// Act

		const { editor } = await render(onChange);
		const pendingBeforeSave = loadPendingSourceEdits(ELEMENT_ID.id).length;
		await waitForAutoSave();

		// Assert

		expect(isHighlighted(editor)).toBe(true);
		expect(pendingBeforeSave).toBe(1);
		expect(onChange.mock.lastCall?.[0]).toContain("extract-1");
		expect(loadPendingSourceEdits(ELEMENT_ID.id)).toEqual([]);
	});

	it("Should keep waiting when saving the highlight fails", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		leavePendingHighlight();

		// Act

		await render(() => Promise.reject(new Error("Busy")));
		await waitForAutoSave();

		// Assert

		expect(loadPendingSourceEdits(ELEMENT_ID.id)).toHaveLength(1);
	});

	it("Should not highlight the pieces again when their highlight is removed before it's saved", async () => {
		// Arrange

		leavePendingHighlight();
		const { store, editor } = await render(() => Promise.resolve());

		// Act

		await act(
			async () =>
				void store.dispatch(
					runReadingCommand({
						type: "remove-highlights",
						highlightIds: ["extract-1"],
					}),
				),
		);
		await waitForAutoSave();

		// Assert

		expect(isHighlighted(editor)).toBe(false);
		const kinds = loadPendingSourceEdits(ELEMENT_ID.id).map(
			({ kind }) => kind,
		);
		expect(kinds).not.toContain("highlight");
	});
});
