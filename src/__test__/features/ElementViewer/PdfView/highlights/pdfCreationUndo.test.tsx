import { act, screen, waitFor } from "@testing-library/react";
import { Notifications, notifications } from "@mantine/notifications";
import userEvent from "@testing-library/user-event";
import PdfFloatingMenu from "../../../../../features/ElementViewer/PdfView/highlights/PdfFloatingMenu";
import PdfHighlightsProvider from "../../../../../features/ElementViewer/PdfView/highlights/PdfHighlightsProvider";
import {
	buildHighlightAnnotations,
	serializeHighlights,
} from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightAnnotations";
import { usePdfHighlights } from "../../../../../features/ElementViewer/PdfView/highlights/pdfHighlightsContext";
import { usePdfHighlightRemoval } from "../../../../../features/ElementViewer/PdfView/highlights/usePdfHighlightRemoval";
import { collectionOpened } from "../../../../../stores/collectedPieces/collectedPiecesReducer";
import {
	createCardAction,
	createExtractAction,
} from "../../../../../stores/elements/elementsActions";
import { trashElementAction } from "../../../../../stores/trash/trashActions";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../stores/elements/elementsActions"));
vi.mock(import("../../../../../stores/trash/trashActions"));

const { getPdfHighlights, updatePdfHighlights, selection } = vi.hoisted(() => {
	const page = {};
	return {
		getPdfHighlights: vi.fn(),
		updatePdfHighlights: vi.fn(() => Promise.resolve()),
		selection: {
			getSnapshot: () => ({
				pages: [
					{
						page,
						segments: [
							{ rect: { x: 0, y: 0, width: 10, height: 10 } },
						],
					},
				],
				range: { start: { page, index: 0 }, end: { page, index: 8 } },
				direction: "forward",
			}),
			readTextInRange: ({
				start,
				end,
			}: Record<"start" | "end", { index: number }>) =>
				Promise.resolve("Selected".slice(start.index, end.index)),
			clear: () => {},
		},
	};
});
vi.mock("../../../../../api/elements/api/elementsApi", () => ({
	getPdfHighlights,
	updatePdfHighlights,
}));
vi.mock("@embedpdf/react/selection", () => ({
	SelectionToken: "selection",
	useSelection: () => selection,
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
	useDocuments: () => ({ getPage: () => null, getPageIndex: () => 0 }),
	useSelector: () => null,
}));

const [KEPT] = buildHighlightAnnotations(
	[{ pageIndex: 4, rect: { x: 0, y: 0, width: 10, height: 10 } }],
	"kept",
	"extract",
	"#FFCD45",
);

function Reader() {
	usePdfHighlightRemoval();
	const { highlights } = usePdfHighlights();
	return (
		<>
			<output>
				{highlights.map(({ custom }) => custom.elementId).join()}
			</output>
			<PdfFloatingMenu
				learningAssetId="book"
				above={false}
				getOpenDelay={() => 0}
				onPassageTaken={() => {}}
				onConfirmRemoval={() => {}}
			/>
		</>
	);
}

describe("undoing an element made in a PDF", () => {
	afterEach(() => act(() => void notifications.clean()));

	it.each([
		["extract", "Create Extract", "Extract created", createExtractAction],
		["card", "Create Cloze", "Cloze created", createCardAction],
	] as const)(
		"Should trash the %s and remove only its highlight when Undo is clicked",
		async (type, button, message, createAction) => {
			// Arrange

			const user = userEvent.setup();
			getPdfHighlights.mockResolvedValue({
				highlightsJson: serializeHighlights([KEPT]),
			});
			vi.mocked(createAction).mockReturnValue(() =>
				Promise.resolve(true),
			);
			vi.mocked(trashElementAction)
				.mockClear()
				.mockReturnValue(() => Promise.resolve(true));
			const { store } = renderWithProviders(
				<>
					<Notifications />
					<PdfHighlightsProvider learningAssetId="book">
						<Reader />
					</PdfHighlightsProvider>
				</>,
			);
			act(() => {
				store.dispatch(
					collectionOpened({
						elementId: { type: "learningAsset", id: "book" },
						saved: [],
					}),
				);
			});
			await user.click(
				await screen.findByRole("button", { name: button }),
			);
			await screen.findByText(message);
			const { id } = vi.mocked(createAction).mock.lastCall![0];
			expect(screen.getByRole("status")).toHaveTextContent(`kept,${id}`);

			// Act

			await user.click(screen.getByRole("button", { name: "Undo" }));

			// Assert

			await waitFor(() =>
				expect(screen.getByRole("status")).toHaveTextContent(/^kept$/),
			);
			expect(trashElementAction).toHaveBeenCalledExactlyOnceWith({
				type,
				id,
			});
			await waitFor(() =>
				expect(updatePdfHighlights).toHaveBeenLastCalledWith(
					expect.objectContaining({
						highlightsJson: serializeHighlights([KEPT]),
					}),
				),
			);
		},
	);

	it("Should remove the highlight on the next visit when the PDF was left before its extract was trashed", async () => {
		// Arrange

		const user = userEvent.setup();
		getPdfHighlights.mockResolvedValue({
			highlightsJson: serializeHighlights([KEPT]),
		});
		vi.mocked(createExtractAction).mockReturnValue(() =>
			Promise.resolve(true),
		);
		let finishTrashing!: (trashed: boolean) => void;
		vi.mocked(trashElementAction).mockReturnValue(
			() => new Promise(resolve => (finishTrashing = resolve)),
		);
		const { store, unmount } = renderWithProviders(
			<>
				<Notifications />
				<PdfHighlightsProvider learningAssetId="book">
					<Reader />
				</PdfHighlightsProvider>
			</>,
		);
		act(() => {
			store.dispatch(
				collectionOpened({
					elementId: { type: "learningAsset", id: "book" },
					saved: [],
				}),
			);
		});
		await user.click(
			await screen.findByRole("button", { name: "Create Extract" }),
		);
		await user.click(await screen.findByRole("button", { name: "Undo" }));
		const { id } = vi.mocked(createExtractAction).mock.lastCall![0];
		unmount();
		await act(async () => finishTrashing(true));
		const [created] = buildHighlightAnnotations(
			[{ pageIndex: 0, rect: { x: 0, y: 0, width: 10, height: 10 } }],
			id,
			"extract",
			"#FFCD45",
		);
		getPdfHighlights.mockResolvedValue({
			highlightsJson: serializeHighlights([KEPT, created]),
		});

		// Act

		renderWithProviders(
			<PdfHighlightsProvider learningAssetId="book">
				<Reader />
			</PdfHighlightsProvider>,
		);
		await act(async () => {});

		// Assert

		expect(screen.getByRole("status")).toHaveTextContent(/^kept$/);
		expect(updatePdfHighlights).toHaveBeenLastCalledWith(
			expect.objectContaining({
				highlightsJson: serializeHighlights([KEPT]),
			}),
		);
	});
});
