import { useCallback, useEffect, useState } from "react";
import { useWindowEvent } from "@mantine/hooks";
import { ActionIcon, Alert, Group, Stack, Text } from "@mantine/core";
import { DrillInIcon, StudyScopeIcon } from "../../../config/icons";
import { OPEN_STUDY_SESSION_SETTINGS_SHORTCUT } from "../../../config/shortcuts";
import { listSavedQueries } from "../../../api/savedQueries/api/savedQueriesApi";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import useApi from "../../../hooks/useApi";
import useAppSelector from "../../../hooks/useAppSelector";
import { useRunCommand } from "../../../commands/useRunCommand";
import { selectStudyScope } from "../../../stores/study/studySelectors";
import { useStudyScopeLabel } from "../../../components/QueryPicker/useStudyScopeLabel";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { SAVED_QUERIES_CHANGED } from "../../../types/events/savedQueriesChangedEvent";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../managers/syncEventManager";

const TARGET_ICON_SIZE = 24;
const ACTION_ICON_SIZE = 18;

/** Tells the user the queue is narrowed, with a way to change it. Hidden for everything. */
export default function StudyScopeBanner() {
	const runCommand = useRunCommand();
	const { callApi } = useApi();
	const scope = useAppSelector(selectStudyScope);
	const [savedQueries, setSavedQueries] = useState<SavedQueryResponseDto[]>(
		[],
	);
	const label = useStudyScopeLabel(scope, savedQueries);
	const savedQueryId =
		scope?.type === "savedQuery" ? scope.savedQueryId : null;

	// Only a saved query's name needs fetching; refetch when it may be stale.
	const refresh = useCallback(() => {
		if (!savedQueryId) return Promise.resolve();
		return callApi(listSavedQueries).then(result => {
			if (result) setSavedQueries(result);
		});
	}, [savedQueryId, callApi]);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	// Renamed or deleted locally, or by another device.
	useWindowEvent(SAVED_QUERIES_CHANGED, () => void refresh());
	useEffect(() => {
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			refresh,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				refresh,
			);
	}, [refresh]);

	if (label === null) return null;

	return (
		<Alert
			variant="light"
			p="xs"
			icon={<StudyScopeIcon size={TARGET_ICON_SIZE} />}
			styles={{
				wrapper: { alignItems: "center" },
				// Lets the body shrink below the name's width so it can truncate.
				body: { minWidth: 0 },
			}}>
			<Group justify="space-between" gap="xs" wrap="nowrap">
				<Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
					<Text size="xs" c="dimmed">
						Scoped to
					</Text>
					{/* Long names are cut with an ellipsis; the tooltip always shows them whole. */}
					<AppTooltip label={label} multiline maw={300} touch>
						<Text size="sm" fw={600} truncate>
							{label}
						</Text>
					</AppTooltip>
				</Stack>
				<AppTooltip
					label="Change study scope"
					shortcut={OPEN_STUDY_SESSION_SETTINGS_SHORTCUT}>
					<ActionIcon
						variant="subtle"
						// Only its icon is gray: an amber hover suits the amber banner.
						c="dimmed"
						aria-label="Change study scope"
						style={{ flexShrink: 0 }}
						onClick={() =>
							runCommand("open-study-session-settings")
						}>
						<DrillInIcon size={ACTION_ICON_SIZE} />
					</ActionIcon>
				</AppTooltip>
			</Group>
		</Alert>
	);
}
