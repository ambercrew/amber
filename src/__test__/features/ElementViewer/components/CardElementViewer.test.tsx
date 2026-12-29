import { OPAQUE } from "../../../../components/Editor/plugins/ClozePlugin/clozeSyntax";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	$selectAll,
	getNearestEditorFromDOMNode,
	LexicalEditor,
} from "lexical";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CardResponseDto } from "../../../../api/elements/dto/anyElementDto";
import { getImageOcclusion } from "../../../../api/imageOcclusion/api/imageOcclusionApi";
import { isCardSyncedFromAnki } from "../../../../api/ankiSync/api/ankiSyncApi";
import CardElementViewer from "../../../../features/ElementViewer/components/CardElementViewer";
import {
	htmlToLexicalJson,
	markdownToLexicalJson,
} from "../../../../components/Editor/lexicalJsonConversion";
import { SearchHighlightRegistry } from "../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SearchHighlightRegistryContext } from "../../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistryContext";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../../managers/syncEventManager";
import { buildOffsetMap } from "../../../../components/Editor/plugins/SearchHighlightPlugin/offsetToPoint";
import { saveOpenEditors } from "../../../../features/ElementViewer/utils/saveOpenEditors";
import { answerShown } from "../../../../stores/study/studyReducer";
import { runReadingCommand } from "../../../../commands/readingCommands";
import { COLLECT_SELECTION_COMMAND } from "../../../../features/ElementViewer/collect/collectCommands";
import {
	highlightEditsFor,
	savePendingSourceEdits,
} from "../../../../features/ElementViewer/utils/pendingSourceEdits";
import { collectedPiecesCommitted } from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPieces } from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import { AppStore } from "../../../../stores/store";
import { CardContent } from "../../../../types/elements/cardContent";
import { CardType } from "../../../../types/elements/cardType";
import { buildOcclusionCardContents } from "../../../../features/ImageOcclusion/utils/occlusionCardContents";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/ankiSync/api/ankiSyncApi"));
vi.mock(import("../../../../api/elements/api/elementsApi"));
vi.mock(import("../../../../api/imageOcclusion/api/imageOcclusionApi"));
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

const ELEMENT_ID = { type: "card" as const, id: "card-1" };

const CONTENTS: Record<CardType, CardContent> = {
	basic: {
		type: "basic",
		front: markdownToLexicalJson("Where is Paris?"),
		back: markdownToLexicalJson("In France"),
	},
	cloze: {
		type: "cloze",
		text: markdownToLexicalJson("{{Paris::city}} is in {{France}}"),
		extra: markdownToLexicalJson("A note"),
	},
	imageOcclusion: {
		type: "imageOcclusion",
		text: buildOcclusionCardContents({
			requestId: "r",
			occlusionId: "occlusion-1",
			src: `amber-asset:${"0".repeat(64)}`,
			altText: "Heart",
			targetKeys: ["a"],
		}).a,
		extra: markdownToLexicalJson("A note"),
	},
};

/** An occlusion with the masks "a" and "b", each a card. */
function mockOcclusion() {
	const mask = (id: string) => ({
		kind: "rect" as const,
		id,
		x: 0,
		y: 0,
		width: 0.1,
		height: 0.1,
		rotation: 0,
		fill: "#ffeba2",
		groupId: null,
	});
	vi.mocked(getImageOcclusion).mockResolvedValue({
		status: "found",
		occlusion: {
			id: "occlusion-1",
			name: "Heart",
			imageAssetId: "0".repeat(64),
			imageWidth: 100,
			imageHeight: 50,
			shapes: [mask("a"), mask("b")],
			mode: "hideAllGuessOne",
		},
	});
}

function card(content: CardContent): CardResponseDto {
	return {
		meta: {
			elementId: ELEMENT_ID,
			name: "Card",
			nameSource: "manual",
			parent: null,
			position: "0",
			tags: [],
			createdAt: "2024-01-01T00:00:00Z",
			modifiedAt: "2024-01-01T00:00:00Z",
			bibliographicalSourceId: null,
			derivedFrom: null,
		},
		content,
	};
}

function render(
	type: CardType,
	{
		inReview,
		onChange = () => Promise.resolve(),
		content = CONTENTS[type],
	}: {
		inReview: boolean;
		content?: CardContent;
		onChange?: (content: CardContent) => Promise<void>;
	},
) {
	vi.mocked(isCardSyncedFromAnki).mockResolvedValue(false);
	const data = card(content);
	const { store, container } = renderWithProviders(
		<SearchHighlightRegistryContext value={new SearchHighlightRegistry()}>
			<CardElementViewer
				elementId={ELEMENT_ID}
				card={data}
				buttons={[]}
				onChange={onChange}
			/>
		</SearchHighlightRegistryContext>,
		{
			preloadedState: {
				elements: {
					tree: [],
					isLoading: false,
					error: null,
					currentElement: { type: "card", data },
					zoomOwnedByCurrentView: false,
				},
				...(inReview && {
					study: {
						status: "studying" as const,
						queue: [{ elementId: ELEMENT_ID, title: "Card" }],
						cardPhase: "question" as const,
						totalCount: 1,
						shownAt: null,
						counts: {
							cards: 0,
							learningAssets: 0,
							extracts: 0,
							finished: 0,
						},
						summary: null,
						studyScope: null,
						daysAhead: null,
						away: false,
						timedElementId: ELEMENT_ID,
						timeSpent: {},
						startedAt: null,
						resume: null,
					},
				}),
			},
		},
	);
	return { store, container };
}

function editorOf(index: number) {
	return getNearestEditorFromDOMNode(
		screen.getAllByLabelText("Rich text editor")[index],
	)!;
}

function addParagraph(index: number, text: string) {
	return act(async () =>
		editorOf(index).update(() =>
			$getRoot().append(
				$createParagraphNode().append($createTextNode(text)),
			),
		),
	);
}

function selectAllAndCollect(editor: LexicalEditor) {
	return act(async () => {
		editor.update(() => void $selectAll(), { discrete: true });
		editor.dispatchCommand(COLLECT_SELECTION_COMMAND, undefined);
	});
}

/** Makes the collected pieces the extract "extract-1", as `useCollectedPieces` does. */
function commitPieces(store: AppStore) {
	const pieces = selectCollectedPieces(store.getState());
	savePendingSourceEdits(
		ELEMENT_ID.id,
		highlightEditsFor("extract-1", pieces),
	);
	store.dispatch(
		collectedPiecesCommitted({
			elementId: { type: "card", id: "source" },
			extractId: "extract-1",
			pieces,
			pdfHighlights: [],
		}),
	);
}

const isHighlighted = (editor: LexicalEditor) =>
	JSON.stringify(editor.getEditorState()).includes("extract-1");

describe("CardElementViewer", () => {
	beforeEach(() => {
		localStorage.clear();
		// jsdom has no layout, so a range has no rects.
		Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	});

	it("Should highlight each side's piece in that side when both are collected into one extract", async () => {
		// Arrange

		const { store } = render("basic", { inReview: false });
		await act(async () => {});
		await selectAllAndCollect(editorOf(0));
		await selectAllAndCollect(editorOf(1));
		const sources = selectCollectedPieces(store.getState()).map(
			({ source }) => source,
		);

		// Act

		await act(async () => commitPieces(store));

		// Assert

		expect(sources).toMatchObject([
			{ seq: 0, text: "Where is Paris?" },
			{ seq: 1, text: "In France" },
		]);
		expect([editorOf(0), editorOf(1)].map(isHighlighted)).toEqual([
			true,
			true,
		]);
	});

	it("Should remove a highlight from the back once it's shown when it was removed while hidden", async () => {
		// Arrange

		const { store } = render("basic", {
			inReview: true,
			content: {
				type: "basic",
				front: "",
				back: htmlToLexicalJson(
					'<p><mark data-highlight-id="extract-1" data-highlight-color="yellow">Paris</mark></p>',
				),
			},
		});
		await act(async () => {});
		store.dispatch(
			runReadingCommand({
				type: "remove-highlights",
				highlightIds: ["extract-1"],
			}),
		);

		// Act

		await act(async () => void store.dispatch(answerShown()));

		// Assert

		expect(screen.getByText("Paris")).toBeInTheDocument();
		expect(isHighlighted(editorOf(1))).toBe(false);
	});

	it("Should say what goes in each side when a basic card's sides are empty", async () => {
		// Arrange

		const empty = markdownToLexicalJson("");

		// Act

		render("basic", {
			inReview: false,
			content: { type: "basic", front: empty, back: empty },
		});
		await act(async () => {});

		// Assert

		expect(screen.getByText("Question...")).toBeInTheDocument();
		expect(screen.getByText("Answer...")).toBeInTheDocument();
		expect(
			screen.queryByText("Type '/' for commands..."),
		).not.toBeInTheDocument();
	});

	it("Should hide the answers in the still editable text and show no extra when a cloze is asked", async () => {
		// Arrange & Act

		const { container } = render("cloze", { inReview: true });
		await act(async () => {});

		// Assert

		const text = screen.getByLabelText("Rich text editor");
		expect(text).toHaveAttribute("contenteditable", "true");
		expect(
			container.querySelector("[data-answer-hidden]"),
		).toContainElement(text);
		expect(screen.queryByText("A note")).not.toBeInTheDocument();
	});

	it("Should find the hint but not the hidden answer when searching a cloze that's asked", async () => {
		// Arrange

		render("cloze", { inReview: true });
		await act(async () => {});

		// Act

		const text = editorOf(0)
			.getEditorState()
			.read(() => buildOffsetMap($getRoot()).text);

		// Assert

		expect(text).toBe(`${OPAQUE}city${OPAQUE} is in ${OPAQUE}${OPAQUE}`);
	});

	it("Should fill the answers into the text and show the extra when a cloze's answer is shown", async () => {
		// Arrange

		const { store, container } = render("cloze", { inReview: true });

		// Act

		await act(async () => void store.dispatch(answerShown()));

		// Assert

		expect(container).toHaveTextContent("{{Paris::city}} is in {{France}}");
		expect(container).not.toHaveTextContent("[...]");
		expect(screen.getByText("A note")).toBeInTheDocument();
	});

	it("Should show one field and a way to add an extra when a cloze without one is open", async () => {
		// Arrange & Act

		render("cloze", {
			inReview: true,
			content: { ...CONTENTS.cloze, extra: null } as CardContent,
		});
		await act(async () => {});

		// Assert

		expect(screen.getAllByLabelText("Rich text editor")).toHaveLength(1);
		expect(
			screen.getByRole("button", { name: /Add extra/ }),
		).toBeInTheDocument();
	});

	it("Should add an empty extra to write in when Add extra is pressed", async () => {
		// Arrange

		const user = userEvent.setup();
		render("cloze", {
			inReview: false,
			content: { ...CONTENTS.cloze, extra: null } as CardContent,
		});
		await act(async () => {});

		// Act

		await user.click(screen.getByRole("button", { name: /Add extra/ }));

		// Assert

		expect(screen.getAllByLabelText("Rich text editor")).toHaveLength(2);
		expect(
			screen.queryByRole("button", { name: /Add extra/ }),
		).not.toBeInTheDocument();
	});

	it("Should remove the extra and save the card without it when Remove extra is pressed", async () => {
		// Arrange

		const onChange = vi.fn((_content: CardContent) => Promise.resolve());
		const user = userEvent.setup();
		render("cloze", { inReview: false, onChange });
		await act(async () => {});

		// Act

		await user.click(screen.getByRole("button", { name: "Remove extra" }));

		// Assert

		expect(screen.getAllByLabelText("Rich text editor")).toHaveLength(1);
		expect(onChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ extra: null }),
		);
		expect(
			screen.getByRole("button", { name: /Add extra/ }),
		).toBeInTheDocument();
	});

	it("Should show the back below the front when a basic card's answer is shown", async () => {
		// Arrange

		const { store } = render("basic", { inReview: true });
		const hiddenAtFirst = screen.queryByText("In France") === null;

		// Act

		await act(async () => void store.dispatch(answerShown()));

		// Assert

		expect(hiddenAtFirst).toBe(true);
		expect(screen.getByText("Where is Paris?")).toBeInTheDocument();
		expect(screen.getByText("In France")).toBeInTheDocument();
	});

	it("Should lift the mask off the same image and show the extra when an occlusion's answer is shown", async () => {
		// Arrange

		mockOcclusion();
		const { store } = render("imageOcclusion", { inReview: true });
		await screen.findByTestId("occlusion-mask-target");
		const asked = screen.getByAltText("Heart");
		const extraWhenAsked = screen.queryByText("A note");

		// Act

		await act(async () => void store.dispatch(answerShown()));

		// Assert

		expect(extraWhenAsked).not.toBeInTheDocument();
		expect(screen.getByTestId("occlusion-mask-revealed")).toBeVisible();
		expect(
			screen.queryByTestId("occlusion-mask-target"),
		).not.toBeInTheDocument();
		// The only image, and never mounted again, so it can't flash or move.
		expect(screen.getByAltText("Heart")).toBe(asked);
		expect(screen.getByText("A note")).toBeInTheDocument();
	});

	it("Should show one image with its mask lifted when an occlusion card is open outside a review", async () => {
		// Arrange

		mockOcclusion();

		// Act

		render("imageOcclusion", {
			inReview: false,
			content: { ...CONTENTS.imageOcclusion, extra: null } as CardContent,
		});

		// Assert

		expect(
			await screen.findByTestId("occlusion-mask-revealed"),
		).toBeInTheDocument();
		expect(screen.getAllByRole("img")).toHaveLength(1);
		expect(screen.getAllByLabelText("Rich text editor")).toHaveLength(1);
	});

	it("Should show the save's error and retry it with the latest content when saving fails", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		const onChange = vi
			.fn<(content: CardContent) => Promise<void>>()
			.mockRejectedValueOnce(new Error("Busy"))
			.mockResolvedValue();
		const user = userEvent.setup();
		render("cloze", { inReview: false, onChange });
		await act(async () => {});
		await addParagraph(1, "Added");

		// Act

		await act(() =>
			defaultGlobalSyncEventManager
				.notifyListeners(ListenerType.PreSyncStart)
				.then(() => {}),
		);
		const error = await screen.findByText("Busy");
		await user.click(screen.getByRole("button", { name: "Try again" }));

		// Assert

		expect(error).not.toBeInTheDocument();
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange.mock.calls[1][0]).toMatchObject({
			type: "cloze",
			extra: expect.stringContaining("Added") as string,
		});
	});

	it("Should keep the error when an older save succeeds after a newer one failed", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		let finishOlder = () => {};
		const onChange = vi
			.fn<(content: CardContent) => Promise<void>>()
			.mockImplementationOnce(
				() => new Promise<void>(resolve => (finishOlder = resolve)),
			)
			.mockRejectedValueOnce(new Error("Busy"));
		render("cloze", { inReview: false, onChange });
		await act(async () => {});
		await addParagraph(0, "First");
		await addParagraph(1, "Second");

		// Act

		let presync = Promise.resolve();
		act(() => {
			presync = defaultGlobalSyncEventManager
				.notifyListeners(ListenerType.PreSyncStart)
				.then(() => {});
		});
		await screen.findByText("Busy");
		await act(async () => {
			finishOlder();
			await presync;
		});

		// Assert

		expect(onChange).toHaveBeenCalledTimes(2);
		expect(screen.getByText("Busy")).toBeInTheDocument();
	});

	it("Should wait for a save under way when the open editors are asked to save", async () => {
		// Arrange

		let finishSaving = () => {};
		const onChange = vi.fn(
			(_content: CardContent) =>
				new Promise<void>(resolve => (finishSaving = resolve)),
		);
		render("cloze", { inReview: false, onChange });
		await act(async () => {});
		await addParagraph(0, "Added");
		const first = saveOpenEditors();
		await act(async () => {});
		const done = vi.fn();

		// Act

		const second = saveOpenEditors().then(done);
		await act(async () => {});
		const doneBefore = done.mock.calls.length;
		await act(async () => {
			finishSaving();
			await Promise.all([first, second]);
		});

		// Assert

		expect(doneBefore).toBe(0);
		expect(done).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledTimes(1);
	});

	it("Should refuse and keep what was typed when the open editors can't be saved", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		render("cloze", {
			inReview: false,
			onChange: () => Promise.reject(new Error("Busy")),
		});
		await act(async () => {});
		await addParagraph(0, "Added");

		// Act

		let error: unknown;
		await act(async () => {
			error = await saveOpenEditors().catch((e: unknown) => e);
		});

		// Assert

		expect(error).toBeInstanceOf(Error);
		expect(screen.getByText("Added")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Try again" }),
		).toBeInTheDocument();
	});
});
