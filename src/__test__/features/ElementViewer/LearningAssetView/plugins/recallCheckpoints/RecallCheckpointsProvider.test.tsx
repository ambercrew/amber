import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	getRecallCheckpoints,
	getRecallSections,
	saveRecallCheckpoint,
} from "../../../../../../api/recall/api/recallApi";
import { RecallCheckpointDto } from "../../../../../../api/recall/dto/recallCheckpointDto";
import {
	RecallSectionDto,
	SectionKey,
} from "../../../../../../api/recall/dto/recallSectionDto";
import SettingsDto from "../../../../../../api/settings/dto/settingsDto";
import {
	ReaderCore,
	ReaderCoreContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/core/readerCoreContext";
import RecallCheckpointsProvider from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/RecallCheckpointsProvider";
import {
	RecallCheckpointsContextValue,
	useRecallCheckpointsContext,
} from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/recallCheckpointsContext";
import {
	emptyCheckpointState,
	finishAttempt,
	setDraft,
	setFeedback,
	startAttempt,
} from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/recallState";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../../../../managers/syncEventManager";
import { renderWithProviders } from "../../../../../test-utils/renderWithProviders";

vi.mock(import("../../../../../../api/recall/api/recallApi"));
vi.mock(import("../../../../../../managers/closeRequestedEventManager"));

const ASSET_ID = "asset-1";

const SECTION: RecallSectionDto = {
	key: "the forgetting curve#0" as SectionKey,
	heading: "The forgetting curve",
	start: { split: 1, block: 4 },
	end: { split: 2, block: 3 },
};

const MISSED = {
	kind: "missed" as const,
	point: "He measured memory by savings.",
	quote: "he measured savings",
	position: { split: 1, block: 6 },
};

const COVERED = {
	kind: "covered" as const,
	point: "Memory fades fast.",
	quote: "memory fades",
	position: { split: 2, block: 1 },
};

function savedCheckpoint(text: string): RecallCheckpointDto {
	return {
		sectionKey: SECTION.key,
		...setDraft(emptyCheckpointState(), text),
	};
}

function Probe({
	onValue,
}: {
	onValue: (value: RecallCheckpointsContextValue) => void;
}) {
	onValue(useRecallCheckpointsContext());
	return null;
}

function renderProvider({ textBlurred = false } = {}) {
	let latest: RecallCheckpointsContextValue | null = null;
	const core = {
		learningAssetId: ASSET_ID,
		onSplitSaved: () => () => {},
		textBlurred,
	} as unknown as ReaderCore;
	renderWithProviders(
		<ReaderCoreContext value={core}>
			<RecallCheckpointsProvider>
				<Probe onValue={value => (latest = value)} />
			</RecallCheckpointsProvider>
		</ReaderCoreContext>,
		{
			preloadedState: {
				settings: { settings: { enableAi: true } as SettingsDto },
			},
		},
	);
	return () => latest!;
}

/** Lets the provider's first sections and checkpoints load. */
async function loaded(context: () => RecallCheckpointsContextValue) {
	await waitFor(() => expect(context().sections).toHaveLength(1));
}

function syncChangedAttempts() {
	return defaultGlobalSyncEventManager.notifyListeners(
		ListenerType.PostSyncComplete,
		{ changedKeys: { recall_attempts: [ASSET_ID] } },
	);
}

describe("RecallCheckpointsProvider", () => {
	beforeEach(() => {
		vi.mocked(getRecallSections).mockResolvedValue([SECTION]);
		vi.mocked(getRecallCheckpoints).mockResolvedValue([]);
		vi.mocked(saveRecallCheckpoint).mockResolvedValue();
	});

	it("Should take the synced checkpoint when the reader didn't change it", async () => {
		// Arrange

		const context = renderProvider();
		await loaded(context);
		vi.mocked(getRecallCheckpoints).mockResolvedValue([
			savedCheckpoint("From another device"),
		]);

		// Act

		await act(syncChangedAttempts);

		// Assert

		expect(context().getState(SECTION.key).attempts[0].text).toBe(
			"From another device",
		);
	});

	it("Should keep a draft typed while a sync's load runs when the load finishes", async () => {
		// Arrange

		const context = renderProvider();
		await loaded(context);
		let finishLoad: (checkpoints: RecallCheckpointDto[]) => void = () => {};
		vi.mocked(getRecallCheckpoints).mockReturnValue(
			new Promise(resolve => (finishLoad = resolve)),
		);
		const sync = syncChangedAttempts();
		await waitFor(() =>
			expect(getRecallCheckpoints).toHaveBeenCalledTimes(2),
		);
		act(() =>
			context().updateState(
				SECTION.key,
				state => setDraft(state, "Typed meanwhile"),
				"soon",
			),
		);

		// Act

		await act(async () => {
			finishLoad([savedCheckpoint("From another device")]);
			await sync;
		});

		// Assert

		expect(context().getState(SECTION.key).attempts[0].text).toBe(
			"Typed meanwhile",
		);
	});

	it("Should save a checkpoint again when a sync starts after its save failed", async () => {
		// Arrange

		const context = renderProvider();
		await loaded(context);
		vi.mocked(saveRecallCheckpoint).mockRejectedValueOnce(
			new Error("The database is busy"),
		);
		await act(async () =>
			context().updateState(
				SECTION.key,
				state => setDraft(state, "Memory fades"),
				"now",
			),
		);

		// Act

		await act(() =>
			defaultGlobalSyncEventManager.notifyListeners(
				ListenerType.PreSyncStart,
			),
		);

		// Assert

		expect(saveRecallCheckpoint).toHaveBeenCalledTimes(2);
		expect(saveRecallCheckpoint).toHaveBeenLastCalledWith(
			expect.objectContaining({
				sectionKey: SECTION.key,
				changedAttempts: [
					expect.objectContaining({
						text: "Memory fades",
						number: 0,
					}),
				],
			}),
		);
	});

	it("Should mark the latest try's missed and wrong points in the gutter when no try is picked", async () => {
		// Arrange

		vi.mocked(getRecallCheckpoints).mockResolvedValue([
			{
				sectionKey: SECTION.key,
				...setFeedback(
					finishAttempt(setDraft(emptyCheckpointState(), "Fades.")),
					0,
					{ summary: "", points: [COVERED, MISSED] },
				),
			},
		]);
		const context = renderProvider();

		// Act

		await loaded(context);

		// Assert

		expect(context().gutterPoints).toEqual([
			{ ...MISSED, from: SECTION.start.block },
		]);
	});

	it("Should mark the picked try's points in the gutter when the reader picks an earlier try", async () => {
		// Arrange

		const first = setFeedback(
			finishAttempt(setDraft(emptyCheckpointState(), "Fades.")),
			0,
			{ summary: "", points: [COVERED, MISSED] },
		);
		vi.mocked(getRecallCheckpoints).mockResolvedValue([
			{
				sectionKey: SECTION.key,
				...finishAttempt(setDraft(startAttempt(first), "Fades fast.")),
			},
		]);
		const context = renderProvider();
		await loaded(context);
		const before = context().gutterPoints;

		// Act

		act(() => context().setViewedAttempt(SECTION.key, 0));

		// Assert

		expect(before).toEqual([]);
		expect(context().viewedAttemptOf(SECTION.key)).toBe(0);
		expect(context().gutterPoints).toEqual([
			{ ...MISSED, from: SECTION.start.block },
		]);
	});

	it("Should mark nothing in the gutter when the text is blurred for a recall", async () => {
		// Arrange

		vi.mocked(getRecallCheckpoints).mockResolvedValue([
			{
				sectionKey: SECTION.key,
				...setFeedback(
					finishAttempt(setDraft(emptyCheckpointState(), "Fades.")),
					0,
					{ summary: "", points: [COVERED, MISSED] },
				),
			},
		]);
		const context = renderProvider({ textBlurred: true });

		// Act

		await loaded(context);

		// Assert

		expect(context().gutterPoints).toEqual([]);
	});
});
