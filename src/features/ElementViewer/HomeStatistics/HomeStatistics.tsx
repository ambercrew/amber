import { Alert, Paper, SimpleGrid, Stack, Title } from "@mantine/core";
import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { getHomeStatistics } from "../../../api/statistics/api/statisticsApi";
import { HomeStatisticsDto } from "../../../api/statistics/dto/homeStatisticsDto";
import {
	CardElementIcon,
	ExtractElementIcon,
	LearningAssetElementIcon,
	StudyTimeIcon,
} from "../../../config/icons";
import useApi from "../../../hooks/useApi";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectElementTree } from "../../../stores/elements/elementsSelectors";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../managers/syncEventManager";
import { formatStudyDuration } from "../../../utils/formatStudyDuration";
import Statistic from "./Statistic";
import StudyActivity from "./StudyActivity";

export default function HomeStatistics() {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const [statistics, setStatistics] = useState<HomeStatisticsDto | null>(
		null,
	);
	// Trashing and restoring reload the tree, and change the due forecast.
	const elementTree = useAppSelector(selectElementTree);

	const load = useCallback(
		() =>
			callApi(getHomeStatistics).then(result => {
				if (!result) return;
				setStatistics(result);
				clearErrorMessage();
			}),
		[callApi, clearErrorMessage],
	);

	useEffect(() => {
		void load();
	}, [load, elementTree]);

	// "Today" and the heatmap's year roll over at midnight.
	useEffect(() => {
		const msUntilMidnight = dayjs().add(1, "day").startOf("day").diff();
		const timeout = setTimeout(() => void load(), msUntilMidnight);
		return () => clearTimeout(timeout);
	}, [load, statistics]);

	useEffect(() => {
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PostSyncComplete,
			load,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PostSyncComplete,
				load,
			);
	}, [load]);

	if (errorMessage && !statistics) {
		return (
			<Alert color="red" title="Couldn't load your statistics">
				{errorMessage}
			</Alert>
		);
	}

	return (
		<Stack gap="md">
			{errorMessage && (
				<Alert color="red" title="Couldn't refresh your statistics">
					{errorMessage}
				</Alert>
			)}
			<Paper withBorder p="md">
				<Stack gap="sm">
					<Title order={3} size="h5">
						Studied today
					</Title>
					{/* Container queries: open sidebars narrow the pane, not the viewport. */}
					<SimpleGrid
						type="container"
						cols={{ base: 1, "290px": 2, "600px": 4 }}
						spacing={{ base: "xs", "600px": "md" }}
						verticalSpacing="md">
						<Statistic
							icon={StudyTimeIcon}
							label="Time"
							value={
								statistics &&
								formatStudyDuration(
									statistics.todayStudyDurationMs,
								)
							}
						/>
						<Statistic
							icon={LearningAssetElementIcon}
							label="Learning assets"
							value={statistics?.learningAssetCount.toLocaleString()}
						/>
						<Statistic
							icon={ExtractElementIcon}
							label="Extracts"
							value={statistics?.extractCount.toLocaleString()}
						/>
						<Statistic
							icon={CardElementIcon}
							label="Cards"
							value={statistics?.cardCount.toLocaleString()}
						/>
					</SimpleGrid>
				</Stack>
			</Paper>

			<StudyActivity statistics={statistics} />
		</Stack>
	);
}
