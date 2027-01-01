import { lexicalJsonToText } from "../../../../../components/Editor/lexicalJsonConversion";
import { ReactNode, useCallback, useMemo, useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import PdfFloatingMenu from "../../../../../features/ElementViewer/PdfView/highlights/PdfFloatingMenu";
import {
	buildHighlightAnnotations,
	PdfHighlightAnnotation,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightAnnotations";
import {
	groupHighlightsByPage,
	PdfHighlightsContext,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightsContext";
import {
	createCardAction,
	createExtractAction,
} from "../../../../../stores/elements/elementsActions";
import {
	collectedPiecesCommitted,
	collectionClosed,
	collectionOpened,
} from "../../../../../stores/collectedPieces/collectedPiecesReducer";
import { loadCollectedPieces } from "../../../../../features/ElementViewer/utils/collectedPiecesStorage";
import { NodeDto } from "../../../../../api/elements/dto/nodeDto";
import { ElementId } from "../../../../../types/elements/elementId";
import { newTreeNode } from "../../../../../utils/elementTree";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";
import SettingsDto from "../../../../../api/settings/dto/settingsDto";
import { CONVERT_SNIPPET_TO_CARDS_PROMPT } from "../../../../../features/Ai/utils/aiPrompts";

vi.mock(import("../../../../../stores/elements/elementsActions"));

const { useSelectionMock, useDocumentsMock } = vi.hoisted(() => ({
	useSelectionMock: vi.fn(),
	useDocumentsMock: vi.fn(),
}));
vi.mock("@embedpdf/react/selection", () => ({
	SelectionToken: "selection",
	useSelection: useSelectionMock,
}));
vi.mock(
	"../../../../../features/ElementViewer/PdfView/core/pdfTextLayoutPlugin",
	() => ({
		usePdfTextLayouts: () => ({
			read: () => Promise.resolve({ charCount: 0, charQuad: () => null }),
		}),
	}),
);
vi.mock("@embedpdf/react/runtime", () => ({
	useDocuments: useDocumentsMock,
	useSelector: (_token: unknown, select: (capability: unknown) => unknown) =>
		select(useSelectionMock()),
}));

const RECT = { x: 0, y: 0, width: 10, height: 10 };
const LEARNING_ASSET_ID = "learningAsset-1";
// Page refs carry the page index plus this, so the fake documents can map them back.
const PAGE_OBJECT_OFFSET = 100;

function pageRef(pageIndex: number) {
	return {
		kind: "objectNumber" as const,
		objectNumber: PAGE_OBJECT_OFFSET + pageIndex,
	};
}

function treeNode(elementId: ElementId): NodeDto {
	return newTreeNode({ elementId, name: elementId.id, position: "a" });
}

const EXTRACT_NODE = treeNode({ type: "extract", id: "element-1" });

function buildHighlight(
	id: string,
	pageIndex = 0,
	{ type, id: elementId } = EXTRACT_NODE.meta.elementId,
): PdfHighlightAnnotation {
	const [highlight] = buildHighlightAnnotations(
		[{ pageIndex, rect: RECT }],
		elementId,
		type === "card" ? "card" : "extract",
		"#FFCD45",
	);
	return { ...highlight, id };
}

/** Holds highlights in state, as `PdfHighlightsProvider` does, without loading or saving them. */
function TestHighlights({
	initial,
	onRemove,
	children,
}: {
	initial: PdfHighlightAnnotation[];
	onRemove: (ids: string[]) => void;
	children: ReactNode;
}) {
	const [highlights, setHighlights] = useState(initial);
	const addHighlights = useCallback(
		(added: PdfHighlightAnnotation[]) =>
			setHighlights(current => [...current, ...added]),
		[],
	);
	const removeHighlights = useCallback(
		(ids: string[]) => {
			onRemove(ids);
			setHighlights(current =>
				current.filter(({ id }) => !ids.includes(id)),
			);
		},
		[onRemove],
	);
	const value = useMemo(
		() => ({
			highlights,
			highlightsByPage: groupHighlightsByPage(highlights),
			addHighlights,
			removeHighlights,
		}),
		[highlights, addHighlights, removeHighlights],
	);
	return (
		<PdfHighlightsContext value={value}>{children}</PdfHighlightsContext>
	);
}

/** Selects `[start, end)` of page 0's `pageText`; the fake reads ranges as string offsets. */
function renderMenu({
	pageText,
	start,
	end,
	highlights = [],
	aiEnabled = false,
	tree = [],
}: {
	pageText: string;
	start: number;
	end: number;
	highlights?: PdfHighlightAnnotation[];
	aiEnabled?: boolean;
	tree?: NodeDto[];
}) {
	const page = pageRef(0);
	const selection = {
		getSnapshot: vi.fn(() => ({
			pages: [{ page, segments: [{ rect: RECT }] }],
			range: {
				start: { page, index: start },
				end: { page, index: end },
			},
			direction: "forward",
		})),
		readTextInRange: vi.fn(
			(range: { start: { index: number }; end: { index: number } }) =>
				Promise.resolve(
					pageText.slice(range.start.index, range.end.index),
				),
		),
		clear: vi.fn(),
	};
	useSelectionMock.mockReturnValue(selection);
	useDocumentsMock.mockReturnValue({
		getPage: () => null,
		getPageIndex: (ref: { objectNumber: number }) =>
			ref.objectNumber - PAGE_OBJECT_OFFSET,
	});
	vi.mocked(createExtractAction).mockReturnValue(() => Promise.resolve(true));
	vi.mocked(createCardAction).mockReturnValue(() => Promise.resolve(true));

	const onPassageTaken = vi.fn();
	const onConfirmRemoval = vi.fn();
	const onRemove = vi.fn();
	const { store } = renderWithProviders(
		<TestHighlights initial={highlights} onRemove={onRemove}>
			<PdfFloatingMenu
				learningAssetId={LEARNING_ASSET_ID}
				above={false}
				getOpenDelay={() => 0}
				onPassageTaken={onPassageTaken}
				onConfirmRemoval={onConfirmRemoval}
			/>
		</TestHighlights>,
		{
			preloadedState: {
				elements: {
					tree,
					isLoading: false,
					error: null,
					currentElement: null,
					zoomOwnedByCurrentView: false,
				},
				settings: {
					settings: { enableAi: aiEnabled } as SettingsDto,
				},
			},
		},
	);

	return { selection, onPassageTaken, onConfirmRemoval, onRemove, store };
}

describe("PdfFloatingMenu", () => {
	it("Should attach the selection and ask the AI for cards when Make cards with AI is clicked", async () => {
		// Arrange

		const { selection, store } = renderMenu({
			pageText: "Selected passage",
			start: 0,
			end: 16,
			aiEnabled: true,
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Make cards with AI" }),
		);

		// Assert

		await waitFor(() => {
			expect(store.getState().ai.snippets).toEqual([
				expect.objectContaining({ text: "Selected passage" }),
			]);
		});
		expect(store.getState().ai.pendingPrompt).toBe(
			CONVERT_SNIPPET_TO_CARDS_PROMPT,
		);
		expect(store.getState().ai.pendingPromptElementId).toMatchObject({
			type: "learningAsset",
		});
		expect(selection.clear).toHaveBeenCalledOnce();
	});

	it("Should not offer Make cards with AI when AI is disabled", async () => {
		// Arrange & Act

		renderMenu({ pageText: "a", start: 0, end: 1 });

		// Assert

		await screen.findByRole("button", { name: "Create Extract" });
		expect(
			screen.queryByRole("button", { name: "Make cards with AI" }),
		).toBeNull();
	});

	it("Should create an extract from the selected text and highlight it when Create Extract is clicked", async () => {
		// Arrange

		const { selection, onPassageTaken } = renderMenu({
			pageText: "Before Selected phrase after",
			start: 7,
			end: 22,
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Create Extract" }),
		);

		// Assert

		await waitFor(() => expect(selection.clear).toHaveBeenCalled());
		const dto = vi.mocked(createExtractAction).mock.calls[0][0];
		expect(dto.content).toContain("Selected phrase");
		expect(dto.content).not.toContain("Before");
		expect(onPassageTaken).toHaveBeenCalledWith(0);
	});

	it("Should keep the selection and add no highlight when creating the extract fails", async () => {
		// Arrange

		const { selection, onPassageTaken } = renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
		});
		vi.mocked(createExtractAction).mockReturnValue(() =>
			Promise.resolve(false),
		);

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Create Extract" }),
		);

		// Assert

		await waitFor(() => expect(createExtractAction).toHaveBeenCalled());
		await act(async () => {});
		expect(selection.clear).not.toHaveBeenCalled();
		expect(onPassageTaken).not.toHaveBeenCalled();
	});

	it("Should hide only the selected occurrence when the selected text repeats on the page", async () => {
		// Arrange

		const { selection } = renderMenu({
			pageText: "Selected first, Selected second",
			start: 16,
			end: 24,
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Create Cloze" }),
		);

		// Assert

		await waitFor(() => expect(selection.clear).toHaveBeenCalled());
		const dto = vi.mocked(createCardAction).mock.calls[0][0];
		if (dto.content.type !== "cloze") throw new Error("Expected a cloze");
		expect(lexicalJsonToText(dto.content.text)).toBe(
			"Selected first, {{Selected}} second",
		);
	});

	it("Should offer Open and Remove when the selection overlaps a highlight", async () => {
		// Arrange & Act

		renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1")],
		});

		// Assert

		expect(
			await screen.findByRole("button", { name: "Open" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remove Highlight" }),
		).toBeInTheDocument();
	});

	it("Should grey out Open and Remove when the highlight is on another page", async () => {
		// Arrange & Act

		renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1", 1)],
		});

		// Assert

		await screen.findByRole("button", { name: "Create Extract" });
		expect(screen.getByRole("button", { name: "Open" })).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		expect(
			screen.getByRole("button", { name: "Remove Highlight" }),
		).toHaveAttribute("aria-disabled", "true");
	});

	it("Should delete the highlight without asking when its element no longer exists", async () => {
		// Arrange

		const { onRemove, onConfirmRemoval } = renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1")],
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Remove Highlight" }),
		);

		// Assert

		expect(onRemove).toHaveBeenCalledWith(["h1"]);
		expect(onConfirmRemoval).not.toHaveBeenCalled();
	});

	it("Should grey out the highlight actions when the highlight is removed", async () => {
		// Arrange

		renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1")],
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Remove Highlight" }),
		);

		// Assert

		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Remove Highlight" }),
			).toHaveAttribute("aria-disabled", "true"),
		);
		expect(screen.getByRole("button", { name: "Open" })).toHaveAttribute(
			"aria-disabled",
			"true",
		);
	});

	it("Should ask to confirm instead of deleting when the highlight's element still exists", async () => {
		// Arrange

		const { onRemove, onConfirmRemoval } = renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1")],
			tree: [EXTRACT_NODE],
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Remove Highlight" }),
		);

		// Assert

		expect(onConfirmRemoval).toHaveBeenCalledWith({
			highlightIds: ["h1"],
			elementIds: [{ type: "extract", id: "element-1" }],
			underCount: 0,
		});
		expect(onRemove).not.toHaveBeenCalled();
	});

	it("Should remove the element's highlights on other pages too when its highlight is removed", async () => {
		// Arrange

		const { onConfirmRemoval } = renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1"), buildHighlight("h2", 1)],
			tree: [EXTRACT_NODE],
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Remove Highlight" }),
		);

		// Assert

		expect(onConfirmRemoval).toHaveBeenCalledWith(
			expect.objectContaining({ highlightIds: ["h1", "h2"] }),
		);
	});

	it("Should count the card under the extract and remove its highlight too when the extract's is removed", async () => {
		// Arrange

		const card: ElementId = { type: "card", id: "card-1" };
		const { onConfirmRemoval } = renderMenu({
			pageText: "Selected phrase",
			start: 0,
			end: 8,
			highlights: [buildHighlight("h1"), buildHighlight("h2", 1, card)],
			tree: [
				{
					...EXTRACT_NODE,
					children: {
						...EXTRACT_NODE.children,
						cards: [treeNode(card)],
					},
				},
			],
		});

		// Act

		fireEvent.click(
			await screen.findByRole("button", { name: "Remove Highlight" }),
		);

		// Assert

		expect(onConfirmRemoval).toHaveBeenCalledWith({
			highlightIds: ["h1", "h2"],
			elementIds: [EXTRACT_NODE.meta.elementId],
			underCount: 1,
		});
	});

	it("Should save the piece for its own document when that was left while its text was read", async () => {
		// Arrange

		localStorage.clear();
		const own = { type: "learningAsset", id: LEARNING_ASSET_ID } as const;
		const { selection, store } = renderMenu({
			pageText: "Selected passage",
			start: 0,
			end: 16,
		});
		let finishReading!: (text: string) => void;
		selection.readTextInRange.mockReturnValue(
			new Promise(resolve => (finishReading = resolve)),
		);
		const collect = await screen.findByRole("button", { name: /Collect/ });
		act(() => {
			store.dispatch(collectionOpened({ elementId: own, saved: [] }));
		});
		fireEvent.click(collect);
		act(() => {
			store.dispatch(collectionClosed());
			store.dispatch(
				collectionOpened({
					elementId: { ...own, id: "other" },
					saved: [],
				}),
			);
		});

		// Act

		await act(async () => finishReading("Selected passage"));

		// Assert

		await waitFor(() =>
			expect(loadCollectedPieces(own)).toMatchObject([
				{ preview: "Selected passage" },
			]),
		);
		expect(loadCollectedPieces({ ...own, id: "other" })).toEqual([]);
	});

	it("Should keep the selection after collecting it until the extract is created", async () => {
		// Arrange

		const { selection, onPassageTaken, store } = renderMenu({
			pageText: "Selected passage",
			start: 0,
			end: 16,
		});

		act(() => {
			store.dispatch(
				collectionOpened({
					elementId: { type: "learningAsset", id: LEARNING_ASSET_ID },
					saved: [],
				}),
			);
		});

		// Act

		fireEvent.click(await screen.findByRole("button", { name: /Collect/ }));

		// Assert

		expect(await screen.findByText("1 piece")).toBeInTheDocument();
		expect(selection.clear).not.toHaveBeenCalled();
		expect(onPassageTaken).toHaveBeenCalledExactlyOnceWith(0);
		act(() => {
			store.dispatch(
				collectedPiecesCommitted({
					elementId: { type: "learningAsset", id: "source" },
					extractId: "extract-1",
					pieces: [],
					pdfHighlights: [],
				}),
			);
		});
		expect(selection.clear).toHaveBeenCalled();
	});
});
