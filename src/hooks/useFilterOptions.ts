import { useCallback, useEffect, useState } from "react";
import { listStudyProfiles } from "../api/study/api/studyProfileApi";
import { STUDY_PROFILES_CHANGED_EVENT } from "../api/study/events/studyProfilesChangedEvent";
import { StudyProfileDto } from "../api/study/dto/studyProfileDto";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../managers/syncEventManager";
import { loadBibliographicalSourcesAction } from "../stores/bibliographicalSources/bibliographicalSourcesActions";
import { selectBibliographicalSources } from "../stores/bibliographicalSources/bibliographicalSourcesSelectors";
import useApi from "./useApi";
import useAppDispatch from "./useAppDispatch";
import useAppSelector from "./useAppSelector";
import { useTauriEvent } from "./useTauriEvent";

/**
 * The sources and study profiles `ElementFilters` offers, loaded once `enabled`.
 * Profiles reload after a sync or a change to them; sources live in the store, which `usePostSyncRefresh` refreshes.
 */
export function useFilterOptions(enabled = true) {
	const dispatch = useAppDispatch();
	const { callApi, errorMessage } = useApi();
	const sources = useAppSelector(selectBibliographicalSources);
	const [profiles, setProfiles] = useState<StudyProfileDto[]>([]);

	const loadProfiles = useCallback(
		() =>
			callApi(listStudyProfiles).then(result => {
				if (result) setProfiles(result);
			}),
		[callApi],
	);

	useEffect(() => {
		if (!enabled) return;
		void callApi(() =>
			Promise.all([
				dispatch(loadBibliographicalSourcesAction()),
				listStudyProfiles(),
			]),
		).then(result => {
			if (result) setProfiles(result[1]);
		});
	}, [enabled, callApi, dispatch]);

	useEffect(() => {
		if (!enabled) return;
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			loadProfiles,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				loadProfiles,
			);
	}, [enabled, loadProfiles]);

	useTauriEvent(STUDY_PROFILES_CHANGED_EVENT, () => {
		if (enabled) void loadProfiles();
	});

	return { sources, profiles, errorMessage };
}
