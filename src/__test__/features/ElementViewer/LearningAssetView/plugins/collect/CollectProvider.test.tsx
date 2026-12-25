import { useEffect, useState } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import CollectProvider from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/CollectProvider";
import {
	ReaderCore,
	ReaderCoreContext,
	SplitContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";
import { setupStore } from "../../../../../../stores/store";
import CollectSplitPlugin from "../../../../../../features/ElementViewer/LearningAssetView/plugins/collect/CollectSplitPlugin";
import ElementEditor from "../../../../../../features/ElementViewer/components/ElementEditor";
import {
	$createParagraphNode,
	$createTextNode,
	$getRoot,
	getNearestEditorFromDOMNode,
	REDO_COMMAND,
	UNDO_COMMAND,
} from "lexical";
import {
	restoreElementAction,
	trashElementAction,
} from "../../../../../../stores/trash/trashActions";
import { findLearningAssetHighlights } from "../../../../../../api/elements/api/elementsApi";
import { $createHighlightNode } from "../../../../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import {
	highlightEditsFor,
	TextPieceSource,
	loadPendingSourceEdits,
	savePendingSourceEdits,
} from "../../../../../../features/ElementViewer/utils/pendingSourceEdits";
import {
	htmlToLexicalJson,
	serializedNodesToLexicalJson,
} from "../../../../../../components/Editor/lexicalJsonConversion";
import {
	collectedPiecesCommitted,
	pieceCollected,
} from "../../../../../../stores/collectedPieces/collectedPiecesReducer";
import { runReadingCommand } from "../../../../../../commands/readingCommands";

vi.mock(import("../../../../../../api/elements/api/elementsApi"));
vi.mock(import("../../../../../../stores/trash/trashActions"));
vi.mock("../../../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

vi.mock(
	"../../../../../../features/ElementViewer/readPoint/readPointContext",
	() => ({ useRecordExtractReadPoint: () => vi.fn() }),
);

const ASSET_ID = "asset-1";
const CONTENT = htmlToLexicalJson("<p>Hello brave world</p>");

const HIGHLIGHTED_CONTENT = serializedNodesToLexicalJson([], () => {
	const paragraph = $createParagraphNode().append(
		$createHighlightNode(["extract-1"], "yellow").append(
			$createTextNode("brave"),
		),
	);
	$getRoot().clear().append(paragraph);
});

const braveIn = (seq: number): TextPieceSource => ({
	kind: "text",
	seq,
	start: 6,
	end: 11,
	text: "brave",
	before: "Hello ",
	after: " world\n",
});

function queueHighlights(...seqs: number[]) {
	savePendingSourceEdits(
		ASSET_ID,
		seqs.map(seq => ({
			id: `edit-${seq}`,
			kind: "highlight",
			seq,
			extractId: "extract-1",
			sources: [braveIn(seq)],
		})),
	);
}

const pendingIds = () => loadPendingSourceEdits(ASSET_ID).map(({ id }) => id);

function renderProvider() {
	const store = setupStore();
	store.dispatch(
		pieceCollected({
			id: "a",
			preview: "a",
			content: "",
			source: {
				kind: "text",
				seq: 4,
				start: 0,
				end: 1,
				text: "a",
				before: "",
				after: "",
			},
		}),
	);
	const core = {
		learningAssetId: ASSET_ID,
		splits: [],
		keepMounted: vi.fn(),
		onSplitSaved: () => () => {},
		hasSplitFailedToLoad: () => false,
		navigate: vi.fn(),
	} as unknown as ReaderCore;
	renderWithProviders(
		<ReaderCoreContext value={core}>
			<CollectProvider />
		</ReaderCoreContext>,
		{ store },
	);
	return { store, navigate: vi.mocked(core.navigate) };
}

/** Splits with real editors, mounted only while the provider keeps them. */
function DistantSplits({
	seqs,
	content = CONTENT,
	onSave,
	onMounted = () => {},
	failedSeqs = [],
	live = [],
}: {
	seqs: number[];
	content?: string;
	onSave: (seq: number, content: string) => Promise<unknown>;
	onMounted?: (count: number) => void;
	failedSeqs?: number[];
	/** Splits mounted throughout, as those on screen are. */
	live?: number[];
}) {
	const [savedListeners] = useState(
		() => new Set<Parameters<ReaderCore["onSplitSaved"]>[0]>(),
	);
	/** What each split was last saved as, which it remounts with. */
	const [stored] = useState(() => new Map<number, string>());
	const [kept, setKept] = useState<readonly number[]>([]);
	const [core] = useState(
		() =>
			({
				learningAssetId: ASSET_ID,
				splits: seqs.map(seq => ({
					seq,
					charCount: 17,
					blockCount: 1,
				})),
				keepMounted: (_owner: string, next: readonly number[]) =>
					setKept(next),
				navigate: () => {},
				hasSplitFailedToLoad: (seq: number) => failedSeqs.includes(seq),
				onSplitSaved: listener => {
					savedListeners.add(listener);
					return () => savedListeners.delete(listener);
				},
			}) satisfies Partial<ReaderCore> as unknown as ReaderCore,
	);
	useEffect(() => {
		onMounted(kept.length);
	}, [kept, onMounted]);
	return (
		<ReaderCoreContext value={core}>
			<CollectProvider>
				{[...new Set([...live, ...kept])].map(seq => (
					<ElementEditor
						key={seq}
						initialContent={stored.get(seq) ?? content}
						buttons={[]}
						onChange={async updated => {
							await onSave(seq, updated);
							stored.set(seq, updated);
							savedListeners.forEach(listener =>
								listener(seq, updated),
							);
						}}>
						<SplitContext value={seq}>
							<CollectSplitPlugin />
						</SplitContext>
					</ElementEditor>
				))}
			</CollectProvider>
		</ReaderCoreContext>
	);
}

/** Split 1 on screen and 5 not, with the extract's highlight just removed from the asset. */
async function renderRemovedOnScreen(
	onSave: (seq: number, content: string) => Promise<unknown>,
) {
	const store = setupStore();
	const { unmount } = renderWithProviders(
		<DistantSplits
			seqs={[1, 5]}
			live={[1]}
			content={HIGHLIGHTED_CONTENT}
			onSave={onSave}
		/>,
		{ store },
	);
	await act(async () => {});
	await act(async () => {
		store.dispatch(
			runReadingCommand({
				type: "remove-highlights",
				highlightIds: ["extract-1"],
				trashed: [{ type: "extract", id: "extract-1" }],
			}),
		);
	});
	const editor = getNearestEditorFromDOMNode(
		screen.getByLabelText("Rich text editor"),
	)!;
	return { editor, unmount };
}

describe("CollectProvider", () => {
	beforeEach(() => localStorage.clear());
	afterEach(() => vi.restoreAllMocks());

	it("Should add the highlights left from an earlier visit when the asset is opened again", async () => {
		// Arrange

		savePendingSourceEdits(ASSET_ID, [
			{
				id: "edit-1",
				kind: "highlight",
				seq: 5,
				extractId: "extract-1",
				sources: [braveIn(5)],
			},
		]);
		const onSave = vi.fn(() => Promise.resolve());

		// Act

		renderWithProviders(<DistantSplits seqs={[1, 5]} onSave={onSave} />);

		// Assert

		await waitFor(() =>
			expect(onSave).toHaveBeenCalledWith(
				5,
				expect.stringContaining("extract-1"),
			),
		);
		expect(loadPendingSourceEdits(ASSET_ID)).toEqual([]);
	});

	it("Should keep the pending highlights when the splits couldn't be loaded", async () => {
		// Arrange

		queueHighlights(1, 5);

		// Act

		renderWithProviders(<DistantSplits seqs={[]} onSave={vi.fn()} />);
		await act(async () => {});

		// Assert

		expect(pendingIds()).toEqual(["edit-1", "edit-5"]);
	});

	it("Should keep only the highlights of a split that failed to load when the others are added", async () => {
		// Arrange

		queueHighlights(1, 5);
		const onSave = vi.fn(() => Promise.resolve());

		// Act

		renderWithProviders(
			<DistantSplits seqs={[1, 5]} failedSeqs={[1]} onSave={onSave} />,
		);

		// Assert

		await waitFor(() => expect(pendingIds()).toEqual(["edit-1"]));
		expect(onSave).toHaveBeenCalledTimes(1);
	});

	it("Should add a highlight on the next visit when its split couldn't be saved", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		queueHighlights(5);
		const onFailedSave = vi.fn(() => Promise.reject(new Error("busy")));
		const { unmount } = renderWithProviders(
			<DistantSplits seqs={[5]} onSave={onFailedSave} />,
		);
		await waitFor(() => expect(onFailedSave).toHaveBeenCalledTimes(1));
		expect(pendingIds()).toEqual(["edit-5"]);
		unmount();
		const onSave = vi.fn(() => Promise.resolve());

		// Act

		renderWithProviders(<DistantSplits seqs={[5]} onSave={onSave} />);

		// Assert

		await waitFor(() => expect(pendingIds()).toEqual([]));
		expect(onSave).toHaveBeenCalledWith(
			5,
			expect.stringContaining("extract-1"),
		);
	});

	it("Should leave the split as it is when an earlier visit already saved its highlight", async () => {
		// Arrange

		queueHighlights(5);
		const onSave = vi.fn(() => Promise.resolve());

		// Act

		renderWithProviders(
			<DistantSplits
				seqs={[5]}
				content={HIGHLIGHTED_CONTENT}
				onSave={onSave}
			/>,
		);

		// Assert

		await waitFor(() => expect(pendingIds()).toEqual([]));
		expect(onSave).not.toHaveBeenCalled();
	});

	it("Should keep a removal pending when its split couldn't be saved", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(findLearningAssetHighlights).mockResolvedValue([
			{ split: 5, block: 0 },
		]);
		const onSave = vi.fn(() => Promise.reject(new Error("busy")));
		const store = setupStore();
		renderWithProviders(
			<DistantSplits
				seqs={[5]}
				content={HIGHLIGHTED_CONTENT}
				onSave={onSave}
			/>,
			{ store },
		);

		// Act

		await act(async () => {
			store.dispatch(
				runReadingCommand({
					type: "remove-highlights",
					highlightIds: ["extract-1"],
				}),
			);
		});
		await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

		// Assert

		expect(loadPendingSourceEdits(ASSET_ID)).toMatchObject([
			{ kind: "unhighlight", seq: 5, highlightIds: ["extract-1"] },
		]);
	});

	it("Should remove a highlight that isn't saved yet when the search can't find it", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(findLearningAssetHighlights).mockResolvedValue([]);
		queueHighlights(5);
		const onSave = vi.fn(() => Promise.reject(new Error("busy")));
		const store = setupStore();
		renderWithProviders(<DistantSplits seqs={[5]} onSave={onSave} />, {
			store,
		});
		await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

		// Act

		await act(async () => {
			store.dispatch(
				runReadingCommand({
					type: "remove-highlights",
					highlightIds: ["extract-1"],
				}),
			);
		});

		// Assert

		await waitFor(() => expect(pendingIds()).toEqual([]));
	});

	it("Should remove an extract's highlights from every split holding one when asked to", async () => {
		// Arrange

		vi.mocked(findLearningAssetHighlights).mockResolvedValue([
			{ split: 1, block: 0 },
			{ split: 5, block: 0 },
		]);
		const onSave = vi.fn((seq: number, content: string) =>
			Promise.resolve([seq, content]),
		);
		const store = setupStore();
		renderWithProviders(
			<DistantSplits
				seqs={[1, 3, 5]}
				content={HIGHLIGHTED_CONTENT}
				onSave={onSave}
			/>,
			{ store },
		);

		// Act

		await act(async () => {
			store.dispatch(
				runReadingCommand({
					type: "remove-highlights",
					highlightIds: ["extract-1"],
				}),
			);
		});

		// Assert

		await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
		expect(onSave.mock.calls.map(([seq]) => seq)).toEqual([1, 5]);
		for (const [, content] of onSave.mock.calls) {
			expect(content).toContain("brave");
			expect(content).not.toContain("extract-1");
		}
	});

	it("Should highlight an unmounted split again when the removal is undone in the one on screen", async () => {
		// Arrange

		vi.mocked(restoreElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		vi.mocked(findLearningAssetHighlights).mockResolvedValue([
			{ split: 1, block: 0 },
			{ split: 5, block: 0 },
		]);
		const saved = new Map<number, string>();
		const { editor } = await renderRemovedOnScreen((seq, content) =>
			Promise.resolve(saved.set(seq, content)),
		);
		await waitFor(() => expect(saved.size).toBe(2));
		const removed = [...saved.values()];

		// Act

		await act(async () => {
			editor.dispatchCommand(UNDO_COMMAND, undefined);
		});

		// Assert

		for (const content of removed)
			expect(content).not.toContain("extract-1");
		await waitFor(() => expect(saved.get(1)).toContain("extract-1"));
		await waitFor(() => expect(saved.get(5)).toContain("extract-1"));
	});

	it("Should leave a split found after the removal was undone highlighted until it's redone", async () => {
		// Arrange

		vi.mocked(restoreElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		vi.mocked(trashElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		let finishSearch!: (found: { split: number; block: number }[]) => void;
		vi.mocked(findLearningAssetHighlights).mockReturnValue(
			new Promise(resolve => (finishSearch = resolve)),
		);
		const saved = new Map<number, string>();
		const { editor } = await renderRemovedOnScreen((seq, content) =>
			Promise.resolve(saved.set(seq, content)),
		);
		await act(async () => {
			editor.dispatchCommand(UNDO_COMMAND, undefined);
		});
		await act(async () => finishSearch([{ split: 5, block: 0 }]));
		const changedAfterUndo = saved.has(5);

		// Act

		await act(async () => {
			editor.dispatchCommand(REDO_COMMAND, undefined);
		});

		// Assert

		expect(changedAfterUndo).toBe(false);
		await waitFor(() => expect(saved.has(5)).toBe(true));
		expect(saved.get(5)).not.toContain("extract-1");
	});

	it("Should keep the highlight on the next visit when its unsaved removal was undone", async () => {
		// Arrange

		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(restoreElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		vi.mocked(findLearningAssetHighlights).mockResolvedValue([]);
		const { editor, unmount } = await renderRemovedOnScreen(() =>
			Promise.reject(new Error("busy")),
		);
		const pendingBeforeUndo = pendingIds();
		await act(async () => {
			editor.dispatchCommand(UNDO_COMMAND, undefined);
		});
		unmount();
		const onSave = vi.fn(() => Promise.resolve());

		// Act

		renderWithProviders(
			<DistantSplits
				seqs={[1, 5]}
				live={[1]}
				content={HIGHLIGHTED_CONTENT}
				onSave={onSave}
			/>,
		);
		await act(async () => {});

		// Assert

		expect(pendingBeforeUndo).toHaveLength(1);
		expect(
			JSON.stringify(
				getNearestEditorFromDOMNode(
					screen.getByLabelText("Rich text editor"),
				)!.getEditorState(),
			),
		).toContain("extract-1");
		expect(onSave).not.toHaveBeenCalled();
	});

	it("Should highlight and save distant splits one at a time in reading order when the extract is created", async () => {
		// Arrange

		const onSave = vi.fn((seq: number, content: string) =>
			Promise.resolve([seq, content]),
		);
		const mountedAtOnce: number[] = [];
		const store = setupStore();
		renderWithProviders(
			<DistantSplits
				seqs={[1, 5]}
				onSave={onSave}
				onMounted={count => mountedAtOnce.push(count)}
			/>,
			{ store },
		);
		const pieces = [5, 1].map(seq => ({
			id: `piece-${seq}`,
			preview: "brave",
			content: "",
			source: braveIn(seq),
		}));
		act(() => {
			for (const piece of pieces) store.dispatch(pieceCollected(piece));
		});
		expect(Math.max(...mountedAtOnce)).toBe(0);

		// Act

		savePendingSourceEdits(
			ASSET_ID,
			highlightEditsFor("extract-1", pieces),
		);
		await act(async () => {
			store.dispatch(
				collectedPiecesCommitted({
					elementId: { type: "learningAsset", id: "source" },
					extractId: "extract-1",
					pieces,
					pdfHighlights: [],
				}),
			);
		});

		// Assert

		await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
		expect(onSave.mock.calls.map(([seq]) => seq)).toEqual([1, 5]);
		for (const [, content] of onSave.mock.calls)
			expect(content).toContain("extract-1");
		expect(Math.max(...mountedAtOnce)).toBe(1);
		expect(mountedAtOnce[mountedAtOnce.length - 1]).toBe(0);
	});

	it("Should scroll to a piece's split when asked to reveal it", () => {
		// Arrange

		const { store, navigate } = renderProvider();
		const root = document.createElement("div");
		const scrollIntoView = vi.fn();
		root.scrollIntoView = scrollIntoView;

		// Act

		act(() => {
			store.dispatch(
				runReadingCommand({
					type: "reveal-collected-piece",
					pieceId: "a",
				}),
			);
		});
		navigate.mock.calls[0][1](root, null);

		// Assert

		expect(navigate).toHaveBeenCalledWith(4, expect.any(Function));
		expect(scrollIntoView).toHaveBeenCalled();
	});
});
