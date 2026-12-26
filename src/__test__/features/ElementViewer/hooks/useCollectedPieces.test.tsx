import { act, screen, waitFor } from "@testing-library/react";
import { addListener } from "@reduxjs/toolkit";
import { Notifications, notifications } from "@mantine/notifications";
import userEvent from "@testing-library/user-event";
import { useCollectedPieces } from "../../../../features/ElementViewer/hooks/useCollectedPieces";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";
import { paths } from "../../../../paths";
import { createExtractAction } from "../../../../stores/elements/elementsActions";
import { trashElementAction } from "../../../../stores/trash/trashActions";
import { runReadingCommand } from "../../../../commands/readingCommands";
import {
	collectedPiecesCommitted,
	collectionClosed,
	highlightRemovalReadyChanged,
	pieceCollected,
} from "../../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectCollectedPiecesOf,
} from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import { loadPendingSourceEdits } from "../../../../features/ElementViewer/utils/pendingSourceEdits";
import { loadCollectedPieces } from "../../../../features/ElementViewer/utils/collectedPiecesStorage";
import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { setupStore } from "../../../../stores/store";
import { useRemoveHighlightsCommand } from "../../../../features/ElementViewer/hooks/useRemoveHighlightsCommand";
import { CollectedPiece } from "../../../../types/elements/collectedPiece";
import { ElementId } from "../../../../types/elements/elementId";
import { CreateExtractDto } from "../../../../types/elements/createExtractDto";

vi.mock(import("../../../../stores/elements/elementsActions"));
vi.mock(import("../../../../stores/trash/trashActions"));

const ELEMENT_ID: ElementId = { type: "learningAsset", id: "asset-1" };
const OTHER_ID: ElementId = { type: "learningAsset", id: "asset-2" };

const TEXT_PIECE: CollectedPiece = {
	id: "text-piece",
	preview: "Light reactions",
	content: htmlToLexicalJson("<p>Light reactions</p>"),
	source: {
		kind: "text",
		seq: 0,
		start: 0,
		end: 15,
		text: "Light reactions",
		before: "",
		after: "",
	},
};

const PDF_PIECE: CollectedPiece = {
	id: "pdf-piece",
	preview: "Figure from page 3",
	content: htmlToLexicalJson("<p>Figure</p>"),
	source: {
		kind: "pdf",
		regions: [{ pageIndex: 2, rect: { x: 1, y: 2, width: 3, height: 4 } }],
	},
};

function Host({ elementId = ELEMENT_ID }: { elementId?: ElementId }) {
	useCollectedPieces(elementId);
	useRemoveHighlightsCommand(elementId.id, () => {});
	return null;
}

function renderHost(created = true) {
	vi.mocked(createExtractAction).mockReturnValue(() =>
		Promise.resolve(created),
	);
	const store = setupStore();
	const view = renderWithProviders(
		<>
			<Notifications />
			<Host />
		</>,
		{ store },
	);
	act(() => {
		store.dispatch(pieceCollected(TEXT_PIECE));
		store.dispatch(pieceCollected(PDF_PIECE));
	});
	return { ...view, store };
}

function createdDto(): CreateExtractDto {
	return vi.mocked(createExtractAction).mock.calls[0][0];
}

describe("useCollectedPieces", () => {
	beforeEach(() => localStorage.clear());
	afterEach(() => {
		vi.mocked(createExtractAction).mockReset();
		// Kept by Mantine across tests otherwise.
		act(() => void notifications.clean());
	});

	it("Should make one extract from every piece with the PDF pieces' highlights when asked to create it", async () => {
		// Arrange

		const { store } = renderHost();

		// Act

		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});

		// Assert

		const dto = createdDto();
		expect(dto.meta.parent).toEqual(ELEMENT_ID);
		expect(dto.content).toContain("Light reactions");
		expect(dto.content).toContain("Figure");
		expect(dto.pdfRegions).toMatchObject([
			{ pageIndex: 2, custom: { elementId: dto.id } },
		]);
		expect(selectCollectedPieces(store.getState())).toEqual([]);
	});

	it("Should tell the views which pieces became the extract when it's created", async () => {
		// Arrange

		const { store } = renderHost();
		const committed = vi.fn();
		store.dispatch(
			addListener({
				actionCreator: collectedPiecesCommitted,
				effect: committed,
			}),
		);

		// Act

		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});

		// Assert

		const [{ payload }] = committed.mock.calls[0] as [
			ReturnType<typeof collectedPiecesCommitted>,
		];
		expect(payload.extractId).toBe(createdDto().id);
		expect(payload.pieces.map(({ id }) => id)).toEqual([
			"text-piece",
			"pdf-piece",
		]);
	});

	it("Should open the new extract when the notification's Open is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderHost();
		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});

		// Act

		await user.click(await screen.findByRole("button", { name: "Open" }));

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			paths.element("extract", createdDto().id),
		);
	});

	it("Should trash the extract, remove its highlights and bring the pieces back when its creation is undone", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(trashElementAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		const { store } = renderHost();
		const commands = vi.fn();
		store.dispatch(
			addListener({
				actionCreator: runReadingCommand,
				effect: ({ payload }) => void commands(payload),
			}),
		);
		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});

		// Act

		await user.click(await screen.findByRole("button", { name: "Undo" }));

		// Assert

		const { id } = createdDto();
		expect(trashElementAction).toHaveBeenCalledExactlyOnceWith({
			type: "extract",
			id,
		});
		expect(commands).toHaveBeenLastCalledWith({
			type: "remove-highlights",
			highlightIds: [id],
			trashed: [{ type: "extract", id }],
		});
		expect(
			selectCollectedPieces(store.getState()).map(piece => piece.id),
		).toEqual(["text-piece", "pdf-piece"]);
	});

	it("Should save the returned pieces when the element was left before the extract was trashed", async () => {
		// Arrange

		const user = userEvent.setup();
		let finishTrashing!: (trashed: boolean) => void;
		vi.mocked(trashElementAction).mockReturnValue(
			() => new Promise(resolve => (finishTrashing = resolve)),
		);
		const { store, unmount } = renderHost();
		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});
		await user.click(await screen.findByRole("button", { name: "Undo" }));
		unmount();

		// Act

		await act(async () => finishTrashing(true));

		// Assert

		// The one a restart brings back: images and unsaved state aside, only local storage outlives it.
		expect(loadCollectedPieces(ELEMENT_ID).map(({ id }) => id)).toEqual([
			"text-piece",
			"pdf-piece",
		]);
	});

	it("Should keep the highlights and pieces as they are when Undo can't trash the extract", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(trashElementAction).mockReturnValue(() =>
			Promise.resolve(false),
		);
		const { store } = renderHost();
		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});
		const commands = vi.fn();
		store.dispatch(
			addListener({
				actionCreator: runReadingCommand,
				effect: ({ payload }) => void commands(payload),
			}),
		);

		// Act

		await user.click(await screen.findByRole("button", { name: "Undo" }));

		// Assert

		expect(commands).not.toHaveBeenCalled();
		expect(selectCollectedPieces(store.getState())).toEqual([]);
	});

	it("Should offer Undo only once the view can remove highlights when the extract was made", async () => {
		// Arrange

		const { store } = renderHost();
		act(() => void store.dispatch(highlightRemovalReadyChanged(false)));
		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});
		await screen.findByRole("button", { name: "Open" });
		const offeredEarly = screen.queryByRole("button", { name: "Undo" });

		// Act

		act(() => void store.dispatch(highlightRemovalReadyChanged(true)));

		// Assert

		expect(offeredEarly).toBeNull();
		expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
	});

	it("Should offer only Open when the element the extract was made from has been left", async () => {
		// Arrange

		const { store } = renderHost();
		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});
		await screen.findByRole("button", { name: "Undo" });

		// Act

		act(() => void store.dispatch(collectionClosed()));

		// Assert

		expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
		expect(screen.getByRole("button", { name: "Open" })).toBeVisible();
	});

	it("Should keep the pieces when the extract can't be created", async () => {
		// Arrange

		const { store } = renderHost(false);

		// Act

		await act(async () => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});

		// Assert

		expect(selectCollectedPieces(store.getState())).toHaveLength(2);
	});

	it("Should bring the pieces back when a discard is undone", async () => {
		// Arrange

		const user = userEvent.setup();
		const { store } = renderHost();
		act(() => {
			store.dispatch(
				runReadingCommand({ type: "discard-collected-pieces" }),
			);
		});
		expect(selectCollectedPieces(store.getState())).toEqual([]);

		// Act

		await user.click(await screen.findByRole("button", { name: "Undo" }));

		// Assert

		expect(selectCollectedPieces(store.getState())).toHaveLength(2);
	});

	it("Should stop offering Undo when the discarded pieces have become an extract", async () => {
		// Arrange

		const { store } = renderHost();
		let finish!: (created: boolean) => void;
		vi.mocked(createExtractAction).mockReturnValue(
			() => new Promise(resolve => (finish = resolve)),
		);
		act(() => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
			store.dispatch(
				runReadingCommand({ type: "discard-collected-pieces" }),
			);
		});
		expect(
			await screen.findByText("2 pieces discarded"),
		).toBeInTheDocument();

		// Act

		await act(async () => finish(true));

		// Assert

		await waitFor(() =>
			expect(screen.queryByText("2 pieces discarded")).toBeNull(),
		);
		expect(selectCollectedPieces(store.getState())).toEqual([]);
	});

	it("Should hide the pieces when the element is left", () => {
		// Arrange

		const { store, unmount } = renderHost();

		// Act

		unmount();

		// Assert

		expect(selectCollectedPieces(store.getState())).toEqual([]);
	});

	it("Should bring the pieces back when the element is opened again", () => {
		// Arrange

		const { store, unmount } = renderHost();
		unmount();

		// Act

		renderWithProviders(<Host />, { store });

		// Assert

		expect(
			selectCollectedPieces(store.getState()).map(({ id }) => id),
		).toEqual(["text-piece", "pdf-piece"]);
	});

	it("Should restore the saved pieces when the app starts again", () => {
		// Arrange

		const { unmount } = renderHost();
		unmount();
		const store = setupStore();

		// Act

		renderWithProviders(<Host />, { store });

		// Assert

		expect(
			selectCollectedPieces(store.getState()).map(({ id }) => id),
		).toEqual(["text-piece", "pdf-piece"]);
	});

	it("Should make only one extract when the element is reopened and Create pressed again before the first is made", async () => {
		// Arrange

		const { store, unmount } = renderHost();
		let finish!: (created: boolean) => void;
		vi.mocked(createExtractAction).mockReturnValue(
			() => new Promise(resolve => (finish = resolve)),
		);
		const create = () =>
			act(() => {
				store.dispatch(
					runReadingCommand({ type: "create-collected-extract" }),
				);
			});
		create();
		unmount();
		renderWithProviders(<Host />, { store });

		// Act

		create();
		await act(async () => finish(true));

		// Assert

		expect(createExtractAction).toHaveBeenCalledTimes(1);
		expect(selectCollectedPieces(store.getState())).toEqual([]);
	});

	it("Should let the extract be created again when the first attempt failed", async () => {
		// Arrange

		const { store } = renderHost(false);
		const create = () =>
			act(async () => {
				store.dispatch(
					runReadingCommand({ type: "create-collected-extract" }),
				);
			});
		await create();

		// Act

		await create();

		// Assert

		expect(createExtractAction).toHaveBeenCalledTimes(2);
	});

	it("Should clear only its own pieces, highlighting nothing, for now, when another element is open by the time it's created", async () => {
		// Arrange

		const { store, unmount } = renderHost();
		let finish!: (created: boolean) => void;
		vi.mocked(createExtractAction).mockReturnValue(
			() => new Promise(resolve => (finish = resolve)),
		);
		const committed = vi.fn();
		store.dispatch(
			addListener({
				actionCreator: collectedPiecesCommitted,
				effect: committed,
			}),
		);
		act(() => {
			store.dispatch(
				runReadingCommand({ type: "create-collected-extract" }),
			);
		});
		unmount();
		renderWithProviders(<Host elementId={OTHER_ID} />, { store });
		act(() => {
			store.dispatch(pieceCollected({ ...TEXT_PIECE, id: "other" }));
		});

		// Act

		await act(async () => finish(true));

		// Assert

		expect(
			selectCollectedPieces(store.getState()).map(({ id }) => id),
		).toEqual(["other"]);
		expect(selectCollectedPiecesOf(store.getState(), ELEMENT_ID)).toEqual(
			[],
		);
		expect(loadCollectedPieces(ELEMENT_ID)).toEqual([]);
		expect(loadCollectedPieces(OTHER_ID)).toHaveLength(1);
		expect(committed).not.toHaveBeenCalled();
		// Its source is highlighted when it's opened again.
		expect(loadPendingSourceEdits(ELEMENT_ID.id)).toMatchObject([
			{ kind: "highlight", seq: 0, extractId: createdDto().id },
		]);
	});
});
