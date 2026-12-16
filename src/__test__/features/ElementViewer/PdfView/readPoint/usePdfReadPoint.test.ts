import { act, renderHook } from "@testing-library/react";
import { createReadingCommandStore } from "../../../../test-utils/readingCommandStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePdfReadPoint } from "../../../../../features/ElementViewer/PdfView/readPoint/usePdfReadPoint";
import { ReadingPosition } from "../../../../../types/elements/readingPosition";
import { PdfViewPosition } from "../../../../../types/elements/pdfViewPosition";

const { updateReadPointMock, stageEvents, notificationsShowMock } = vi.hoisted(
	() => ({
		updateReadPointMock: vi.fn(),
		// The latest page-change handler the hook handed `useStageEvent`, which re-reads it per event.
		stageEvents: {
			onPageChanged: null as
				((event: { pageIndex: number }) => void) | null,
		},
		notificationsShowMock: vi.fn(),
	}),
);

vi.mock("../../../../../api/elements/api/elementsApi", () => ({
	updateReadPoint: updateReadPointMock,
}));

vi.mock("@embedpdf/react/stage", () => ({
	useStageEvent: (
		_select: unknown,
		handler: (event: { pageIndex: number }) => void,
	) => {
		stageEvents.onPageChanged = handler;
	},
}));

vi.mock("@mantine/notifications", () => ({
	notifications: { show: notificationsShowMock },
}));

// useAutoSave hooks into the Tauri-backed app-close and sync managers on mount;
// stub them so only its save and flush logic runs.
vi.mock("../../../../../managers/closeRequestedEventManager", () => ({
	defaultCloseRequestedEventManager: {
		addHandler: vi.fn(),
		removeHandler: vi.fn(),
	},
}));

vi.mock("../../../../../managers/syncEventManager", () => ({
	defaultGlobalSyncEventManager: {
		addListener: vi.fn(),
		removeListener: vi.fn(),
	},
	ListenerType: {
		PreSyncStart: "PreSyncStart",
		PreSyncComplete: "PreSyncComplete",
	},
}));

interface PageChangeEvent {
	documentId: string;
	pageNumber: number;
	totalPages: number;
}

/** A stand-in for the Stage's current page, exposing `emitPageChange` so tests can drive the page the hook tracks. */
function createFakeScrollCapability() {
	let currentPage = 1;
	const capability = {
		getCurrentPage: () => currentPage,
		emitPageChange: (event: PageChangeEvent) => {
			currentPage = event.pageNumber;
			stageEvents.onPageChanged?.({ pageIndex: event.pageNumber - 1 });
		},
	};

	return { capability };
}

const goToPage = vi.fn();

const DOCUMENT_ID = "doc-1";
const LEARNING_ASSET_ID = "r1";

const PAGE_COUNT = 10;

/** Rerenders the last rendered hook as the core does once the first layout is ready. */
let finishLayout: () => void;

let readingCommands = createReadingCommandStore();

function renderPdfReadPoint(overrides: {
	initial: ReadingPosition;
	initialViewPosition?: PdfViewPosition;
	getMenuPage?: () => number | null;
}) {
	const { initial, initialViewPosition, getMenuPage } = overrides;
	const rendered = renderHook(
		({ layoutReady }) =>
			usePdfReadPoint({
				learningAssetId: LEARNING_ASSET_ID,
				documentId: DOCUMENT_ID,
				initial,
				initialViewPosition,
				layoutReady,
				pageCount: PAGE_COUNT,
				goToPage,
				getCurrentPage: capability.getCurrentPage,
				getMenuPage,
			}),
		{
			initialProps: { layoutReady: false },
			wrapper: readingCommands.wrapper,
		},
	);
	finishLayout = () => rendered.rerender({ layoutReady: true });
	return rendered;
}

let capability: ReturnType<typeof createFakeScrollCapability>["capability"];

describe("usePdfReadPoint", () => {
	beforeEach(() => {
		readingCommands = createReadingCommandStore();
		vi.useFakeTimers();
		updateReadPointMock.mockResolvedValue(undefined);
		const fake = createFakeScrollCapability();
		capability = fake.capability;
		stageEvents.onPageChanged = null;
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it("Should scroll to the saved page when the first layout is ready", () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });

		// Act

		finishLayout();

		// Assert

		expect(goToPage).toHaveBeenCalledWith(4, {
			behavior: "instant",
			opening: true,
		});
	});

	it("Should land on the view position instead of the read point when one is given", () => {
		// Arrange

		const position = {
			pageIndex: 6,
			fractionX: 0,
			fractionY: 0.3,
			currentPageIndex: 6,
		};
		renderPdfReadPoint({
			initial: { split: 4, block: 0 },
			initialViewPosition: position,
		});

		// Act

		finishLayout();

		// Assert

		expect(goToPage).toHaveBeenCalledWith(7, {
			behavior: "instant",
			position,
			opening: true,
		});
	});

	it("Should go to the page being read when the view position's top is on the page before", () => {
		// Arrange

		const position = {
			pageIndex: 6,
			fractionX: 0,
			fractionY: 0.95,
			currentPageIndex: 7,
		};
		renderPdfReadPoint({
			initial: { split: 8, block: 0 },
			initialViewPosition: position,
		});

		// Act

		finishLayout();

		// Assert

		expect(goToPage).toHaveBeenCalledWith(8, {
			behavior: "instant",
			position,
			opening: true,
		});
	});

	it("Should fall back to the read point when the view position's page is gone", () => {
		// Arrange

		renderPdfReadPoint({
			initial: { split: 4, block: 0 },
			initialViewPosition: {
				pageIndex: 40,
				fractionX: 0,
				fractionY: 0,
				currentPageIndex: 40,
			},
		});

		// Act

		finishLayout();

		// Assert

		expect(goToPage).toHaveBeenCalledWith(4, {
			behavior: "instant",
			opening: true,
		});
	});

	it("Should clamp the restored page to the document's total page count", () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 40, block: 0 } });

		// Act

		finishLayout();

		// Assert

		expect(goToPage).toHaveBeenCalledWith(10, {
			behavior: "instant",
			opening: true,
		});
	});

	it("Should not scroll on restore when there is no saved read point", () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 0, block: 0 } });

		// Act

		finishLayout();

		// Assert

		expect(goToPage).not.toHaveBeenCalled();
	});

	it("Should not scroll when the first layout is not ready yet", () => {
		// Arrange

		// Act

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });

		// Assert

		expect(goToPage).not.toHaveBeenCalled();
	});

	it("Should not persist the current page before the initial restore has landed", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });

		// Act

		await act(async () => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 6,
				totalPages: 10,
			});
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).not.toHaveBeenCalled();
	});

	it("Should persist the current page after scrolling once restored", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });

		// Act

		finishLayout();
		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 6,
				totalPages: 10,
			});
		});
		await act(async () => {
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 6, block: 0 },
		});
	});

	it("Should not persist a read point identical to the last saved one", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });
		finishLayout();

		// Act

		await act(async () => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 4,
				totalPages: 10,
			});
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).not.toHaveBeenCalled();
	});

	it("Should persist the right-clicked page when a manual set is requested from the context menu", async () => {
		// Arrange

		renderPdfReadPoint({
			initial: { split: 4, block: 0 },
			getMenuPage: () => 9,
		});
		finishLayout();

		// Act

		await act(async () => {
			readingCommands.send({ type: "set-read-point" });
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 9, block: 0 },
		});
	});

	it("Should persist the current page when a manual set is requested", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });
		finishLayout();
		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 7,
				totalPages: 10,
			});
		});

		// Act

		await act(async () => {
			readingCommands.send({ type: "set-read-point" });
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 7, block: 0 },
		});
	});

	it("Should stop automatic tracking after a manual set is requested", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });
		finishLayout();
		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 7,
				totalPages: 10,
			});
		});
		await act(async () => {
			readingCommands.send({ type: "set-read-point" });
			await vi.runAllTimersAsync();
		});

		// Act

		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 9,
				totalPages: 10,
			});
		});
		await act(async () => {
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledTimes(1);
		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 7, block: 0 },
		});
	});

	it("Should clear the read point when a manual clear is requested", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });

		// Act

		await act(async () => {
			readingCommands.send({ type: "clear-read-point" });
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 0, block: 0 },
		});
	});

	it("Should stop automatic tracking after a manual clear is requested", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });
		finishLayout();
		await act(async () => {
			readingCommands.send({ type: "clear-read-point" });
			await vi.runAllTimersAsync();
		});

		// Act

		await act(async () => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 9,
				totalPages: 10,
			});
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledTimes(1);
		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 0, block: 0 },
		});
	});

	it("Should show a notification instead of scrolling when a goto is requested with no saved read point", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 0, block: 0 } });

		// Act

		await act(async () => {
			readingCommands.send({ type: "go-to-read-point" });
		});

		// Assert

		expect(notificationsShowMock).toHaveBeenCalledWith({
			message: "No read point set",
		});
		expect(goToPage).not.toHaveBeenCalled();
	});

	it("Should scroll to the saved page when a goto is requested", async () => {
		// Arrange

		renderPdfReadPoint({ initial: { split: 4, block: 0 } });

		// Act

		await act(async () => {
			readingCommands.send({ type: "go-to-read-point" });
		});

		// Assert

		expect(goToPage).toHaveBeenCalledWith(4);
	});

	it("Should keep the displayed read point when a highlight is created", async () => {
		// Arrange

		const { result } = renderPdfReadPoint({
			initial: { split: 4, block: 0 },
		});

		// Act

		await act(async () => {
			result.current.recordExtractReadPoint(9);
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(result.current.displayed).toEqual({ split: 4, block: 0 });
	});

	it("Should scroll to the displayed read point when a goto is requested after a highlight is created", async () => {
		// Arrange

		const { result } = renderPdfReadPoint({
			initial: { split: 4, block: 0 },
		});
		await act(async () => {
			result.current.recordExtractReadPoint(9);
			await vi.runAllTimersAsync();
		});

		// Act

		await act(async () => {
			readingCommands.send({ type: "go-to-read-point" });
		});

		// Assert

		expect(goToPage).toHaveBeenLastCalledWith(4);
	});

	it("Should persist the read point when a highlight is created", async () => {
		// Arrange

		const { result } = renderPdfReadPoint({
			initial: { split: 1, block: 0 },
		});

		// Act

		await act(async () => {
			result.current.recordExtractReadPoint(6);
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 6, block: 0 },
		});
	});

	it("Should stop automatic tracking after a highlight is created", async () => {
		// Arrange

		const { result } = renderPdfReadPoint({
			initial: { split: 1, block: 0 },
		});
		finishLayout();
		await act(async () => {
			result.current.recordExtractReadPoint(6);
			await vi.runAllTimersAsync();
		});

		// Act

		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 9,
				totalPages: 10,
			});
		});
		await act(async () => {
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledTimes(1);
		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 6, block: 0 },
		});
	});

	it("Should not let a highlight relocate a read point that was already set manually", async () => {
		// Arrange

		const { result } = renderPdfReadPoint({
			initial: { split: 1, block: 0 },
		});
		finishLayout();
		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 3,
				totalPages: 10,
			});
		});
		await act(async () => {
			readingCommands.send({ type: "set-read-point" });
			await vi.runAllTimersAsync();
		});

		// Act

		await act(async () => {
			result.current.recordExtractReadPoint(8);
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledTimes(1);
		expect(updateReadPointMock).toHaveBeenCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 3, block: 0 },
		});
	});

	it("Should let a manual set override a read point that was already set by a highlight", async () => {
		// Arrange

		const { result } = renderPdfReadPoint({
			initial: { split: 1, block: 0 },
		});
		finishLayout();
		act(() => {
			capability.emitPageChange({
				documentId: DOCUMENT_ID,
				pageNumber: 3,
				totalPages: 10,
			});
		});
		await act(async () => {
			result.current.recordExtractReadPoint(8);
			await vi.runAllTimersAsync();
		});

		// Act

		await act(async () => {
			readingCommands.send({ type: "set-read-point" });
			await vi.runAllTimersAsync();
		});

		// Assert

		expect(updateReadPointMock).toHaveBeenCalledTimes(2);
		expect(updateReadPointMock).toHaveBeenLastCalledWith({
			learningAssetId: LEARNING_ASSET_ID,
			readPoint: { split: 3, block: 0 },
		});
	});
});
