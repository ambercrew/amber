import {
	PropsWithChildren,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useDebouncedCallback } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
	getRecallCheckpoints,
	getRecallSections,
	saveRecallCheckpoint,
} from "../../../../../api/recall/api/recallApi";
import {
	RecallSectionDto,
	SectionKey,
} from "../../../../../api/recall/dto/recallSectionDto";
import { STUDY_PROFILES_CHANGED_EVENT } from "../../../../../api/study/events/studyProfilesChangedEvent";
import useApi from "../../../../../hooks/useApi";
import { useTauriEvent } from "../../../../../hooks/useTauriEvent";
import useAppSelector from "../../../../../hooks/useAppSelector";
import { selectCurrentElementDetails } from "../../../../../stores/elementDetails/elementDetailsSelectors";
import { selectSettings } from "../../../../../stores/settings/settingsSelectors";
import { syncChangedKey } from "../../../../../utils/syncChangedKeys";
import { defaultCloseRequestedEventManager } from "../../../../../managers/closeRequestedEventManager";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
	SyncResult,
} from "../../../../../managers/syncEventManager";
import { useReaderCore } from "../../core/readerCoreContext";
import {
	RecallCheckpointsContext,
	RecallGutterPoint,
	RecallPersist,
} from "./recallCheckpointsContext";
import {
	checkpointChanges,
	emptyCheckpointState,
	RecallCheckpointState,
} from "./recallState";
import { quoteSearchStart } from "./quoteRange";

/** How long typing pauses before a draft is saved. */
const DRAFT_SAVE_DELAY_MS = 800;

/** How long after a split's last save its sections are found again, so typing doesn't refetch them on every pause. */
const SECTIONS_REFRESH_DELAY_MS = 2000;

/** Finds the sections the open learning asset's profile asks to recall, and keeps what the reader did at each. */
export default function RecallCheckpointsProvider({
	children,
}: PropsWithChildren) {
	const { learningAssetId, onSplitSaved, textBlurred } = useReaderCore();
	const profile = useAppSelector(selectCurrentElementDetails)
		?.effectiveProfile.profile;
	const settings = useAppSelector(selectSettings);
	const aiAvailable = !!settings?.enableAi;
	const enabled = profile?.recallEnabled;
	const headingLevel = profile?.recallHeadingLevel;
	const minWords = profile?.recallMinWords;
	const closeHandlerId = useId();

	const { callApi, errorMessage, clearErrorMessage } = useApi();
	useEffect(() => {
		if (!errorMessage) return;
		notifications.show({ message: errorMessage, color: "red" });
		clearErrorMessage();
	}, [errorMessage, clearErrorMessage]);

	// Asked for again after edits, which move blocks; the old ones stay shown meanwhile.
	const [contentVersion, setContentVersion] = useState(0);
	const refreshSections = useDebouncedCallback(
		() => setContentVersion(version => version + 1),
		SECTIONS_REFRESH_DELAY_MS,
	);
	useEffect(
		() => onSplitSaved(refreshSections),
		[onSplitSaved, refreshSections],
	);

	// The profile may have changed on another device or in Settings, which the open element's details
	// don't follow, so these refetch and the backend decides, returning none with recall off.
	useTauriEvent(STUDY_PROFILES_CHANGED_EVENT, () =>
		setContentVersion(version => version + 1),
	);

	// Kept with the settings they were found for, so a change of settings shows none until found again.
	const settingsKey = `${enabled}:${headingLevel}:${minWords}`;
	const [found, setFound] = useState<{
		settingsKey: string;
		sections: RecallSectionDto[];
	} | null>(null);
	useEffect(() => {
		let cancelled = false;
		void callApi(() => getRecallSections(learningAssetId)).then(
			sections => {
				// Reading goes on without checkpoints when they can't be found.
				if (!cancelled)
					setFound({ settingsKey, sections: sections ?? [] });
			},
		);
		return () => {
			cancelled = true;
		};
	}, [callApi, learningAssetId, settingsKey, contentVersion]);
	const sections = useMemo(
		() => (found?.settingsKey === settingsKey ? found.sections : []),
		[found, settingsKey],
	);

	// Checkpoints show only once loaded, so a saved one is never overwritten by a fresh state.
	const statesRef = useRef<Map<SectionKey, RecallCheckpointState> | null>(
		null,
	);
	const [states, setStates] = useState<Map<
		SectionKey,
		RecallCheckpointState
	> | null>(null);
	// Each section as last saved, so a save sends only the attempts changed since.
	const savedRef = useRef(new Map<SectionKey, RecallCheckpointState>());
	// Sections changed while a load runs keep their local state over the loaded one.
	const changedDuringLoadRef = useRef(new Set<SectionKey>());
	// A pending draft save per section, flushed before a sync, on close and when the view closes.
	const timersRef = useRef(new Map<SectionKey, number>());
	// Saves run one after another, so an older state never commits after a newer one.
	const saveChainRef = useRef<Promise<void>>(Promise.resolve());
	// Sections whose last save failed, kept over loads and retried on the next flush.
	const failedKeysRef = useRef(new Set<SectionKey>());
	const load = useCallback(async () => {
		// Drafts not saved yet are newer than anything loaded, so they're kept too.
		changedDuringLoadRef.current = new Set([
			...timersRef.current.keys(),
			...failedKeysRef.current,
		]);
		const changed = changedDuringLoadRef.current;
		await saveChainRef.current;
		const saved = await callApi(() =>
			getRecallCheckpoints(learningAssetId),
		);
		if (!saved || changed !== changedDuringLoadRef.current) return;
		const lastSaved = new Map(
			saved.map(({ sectionKey, status, attempts }) => [
				sectionKey,
				{ status, attempts },
			]),
		);
		// A sync may bring a checkpoint before its attempts; it shows an empty one until they arrive.
		const loaded = new Map(
			[...lastSaved].map(([key, state]) => [
				key,
				state.attempts.length > 0
					? state
					: {
							...state,
							attempts: emptyCheckpointState().attempts,
						},
			]),
		);
		for (const key of changed) {
			const local = statesRef.current?.get(key);
			if (local) loaded.set(key, local);
			const previous = savedRef.current.get(key);
			if (previous) lastSaved.set(key, previous);
			else lastSaved.delete(key);
		}
		savedRef.current = lastSaved;
		statesRef.current = loaded;
		setStates(loaded);
	}, [callApi, learningAssetId]);
	useEffect(() => {
		void load();
	}, [load]);

	// Another device may have recalled here, edited the text or placed its sections; these rows start with the asset's id.
	useEffect(() => {
		const reload = async (result?: SyncResult) => {
			const changedKeys = result?.changedKeys ?? null;
			if (
				syncChangedKey(
					changedKeys,
					learningAssetId,
					table =>
						table === "learning_asset_splits" ||
						table === "recall_sections" ||
						table === "recall_section_settings",
				) ||
				// Keyed by profile, so any profile's change may be this asset's.
				!changedKeys ||
				!!changedKeys.study_profiles?.length
			)
				setContentVersion(version => version + 1);
			if (
				syncChangedKey(
					changedKeys,
					learningAssetId,
					table =>
						table === "recall_checkpoints" ||
						table === "recall_attempts",
				)
			)
				await load();
		};
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			reload,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				reload,
			);
	}, [learningAssetId, load]);

	// The section whose last save failed; a later save of it clears the error.
	const { callApi: callSaveApi, errorMessage: saveErrorMessage } = useApi();
	const [saveErrorKey, setSaveErrorKey] = useState<SectionKey | null>(null);
	const saveError = useMemo(
		() =>
			saveErrorKey !== null && saveErrorMessage
				? { key: saveErrorKey, message: saveErrorMessage }
				: null,
		[saveErrorKey, saveErrorMessage],
	);
	const persist = useCallback(
		(key: SectionKey) => {
			const state = statesRef.current?.get(key);
			if (!state) return;
			const request = {
				learningAssetId,
				sectionKey: key,
				...checkpointChanges(savedRef.current.get(key), state),
			};
			saveChainRef.current = saveChainRef.current.then(async () => {
				const saved = await callSaveApi(async () => {
					await saveRecallCheckpoint(request);
					return true;
				});
				if (saved) {
					savedRef.current.set(key, state);
					failedKeysRef.current.delete(key);
				} else failedKeysRef.current.add(key);
				setSaveErrorKey(previous =>
					saved ? (previous === key ? null : previous) : key,
				);
			});
		},
		[callSaveApi, learningAssetId],
	);

	// Resolves nothing, as a sync's refresh takes `true` to mean the element's own content was saved.
	const flush = useCallback(async () => {
		const timers = timersRef.current;
		for (const timer of timers.values()) window.clearTimeout(timer);
		for (const key of new Set([...timers.keys(), ...failedKeysRef.current]))
			persist(key);
		timers.clear();
		await saveChainRef.current;
	}, [persist]);
	useEffect(() => {
		for (const type of [
			ListenerType.PreSyncStart,
			ListenerType.PreSyncComplete,
		])
			defaultGlobalSyncEventManager.addListener(type, flush);
		const closeHandlerName = `recall-checkpoints-${closeHandlerId}`;
		defaultCloseRequestedEventManager.addHandler(closeHandlerName, {
			cb: flush,
			priority: 0,
		});
		return () => {
			for (const type of [
				ListenerType.PreSyncStart,
				ListenerType.PreSyncComplete,
			])
				defaultGlobalSyncEventManager.removeListener(type, flush);
			defaultCloseRequestedEventManager.removeHandler(closeHandlerName);
			void flush();
		};
	}, [flush, closeHandlerId]);

	const getState = useCallback(
		(key: SectionKey) => states?.get(key) ?? emptyCheckpointState(),
		[states],
	);
	const updateState = useCallback(
		(
			key: SectionKey,
			update: (state: RecallCheckpointState) => RecallCheckpointState,
			when: RecallPersist,
		) => {
			const current = statesRef.current;
			if (!current) return;
			const next = new Map(current).set(
				key,
				update(current.get(key) ?? emptyCheckpointState()),
			);
			statesRef.current = next;
			setStates(next);
			changedDuringLoadRef.current.add(key);

			const timers = timersRef.current;
			window.clearTimeout(timers.get(key));
			timers.delete(key);
			if (when === "now") persist(key);
			else
				timers.set(
					key,
					window.setTimeout(() => {
						timers.delete(key);
						persist(key);
					}, DRAFT_SAVE_DELAY_MS),
				);
		},
		[persist],
	);

	// The try each card's picker shows, absent for the latest; here so the gutter follows it and a remounted card keeps it.
	const [viewedAttempts, setViewedAttempts] = useState<
		ReadonlyMap<SectionKey, number>
	>(() => new Map());
	const setViewedAttempt = useCallback(
		(key: SectionKey, attempt: number | null) =>
			setViewedAttempts(previous => {
				if (previous.get(key) === (attempt ?? undefined))
					return previous;
				const next = new Map(previous);
				if (attempt === null) next.delete(key);
				else next.set(key, attempt);
				return next;
			}),
		[],
	);
	const viewedAttemptOf = useCallback(
		(key: SectionKey) => viewedAttempts.get(key) ?? null,
		[viewedAttempts],
	);
	// The viewed try's gaps, whether or not its feedback is expanded; a covered point needs nothing done.
	const gutterPoints = useMemo(
		() =>
			// While the reader writes, the gaps' passages would give answers away.
			aiAvailable && states && !textBlurred
				? sections.flatMap(section => {
						const state = states.get(section.key);
						const last = (state?.attempts.length ?? 0) - 1;
						const attempt = Math.min(
							viewedAttempts.get(section.key) ?? last,
							last,
						);
						const feedback =
							state?.status === "shown"
								? state.attempts[attempt]?.feedback
								: null;
						return (feedback?.points ?? []).flatMap(
							(point): RecallGutterPoint[] =>
								point.kind === "covered"
									? []
									: [
											{
												...point,
												kind: point.kind,
												from: quoteSearchStart(
													section.start,
													point.position,
												),
											},
										],
						);
					})
				: [],
		[aiAvailable, states, textBlurred, sections, viewedAttempts],
	);

	const [feedbackPending, setFeedbackPendingKeys] = useState<
		ReadonlySet<SectionKey>
	>(() => new Set());
	const setFeedbackPending = useCallback(
		(key: SectionKey, pending: boolean) =>
			setFeedbackPendingKeys(previous => {
				if (previous.has(key) === pending) return previous;
				const next = new Set(previous);
				if (pending) next.add(key);
				else next.delete(key);
				return next;
			}),
		[],
	);

	const value = useMemo(
		() => ({
			sections: states ? sections : [],
			aiAvailable,
			getState,
			updateState,
			saveError,
			feedbackPending,
			setFeedbackPending,
			gutterPoints,
			viewedAttemptOf,
			setViewedAttempt,
		}),
		[
			states,
			sections,
			aiAvailable,
			getState,
			updateState,
			saveError,
			feedbackPending,
			setFeedbackPending,
			gutterPoints,
			viewedAttemptOf,
			setViewedAttempt,
		],
	);

	return (
		<RecallCheckpointsContext value={value}>
			{children}
		</RecallCheckpointsContext>
	);
}
