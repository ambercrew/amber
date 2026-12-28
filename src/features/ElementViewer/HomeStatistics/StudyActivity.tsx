import {
	ActionIcon,
	Group,
	Paper,
	SimpleGrid,
	Stack,
	Text,
	Title,
} from "@mantine/core";
import dayjs from "dayjs";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
	DateFilter,
	ElementFilter,
} from "../../../api/savedQueries/dto/elementFilter";
import { HomeStatisticsDto } from "../../../api/statistics/dto/homeStatisticsDto";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { NextYearIcon, PreviousYearIcon } from "../../../config/icons";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { paths } from "../../../paths";
import { browserOpenedWith } from "../../../stores/elementsBrowser/elementsBrowserReducer";
import ActivityHeatmap from "./ActivityHeatmap";
import Statistic from "./Statistic";

/** A year's heatmap, with arrows to earlier years and to next year's reviews due, and the user's streaks. */
export default function StudyActivity({
	statistics,
}: {
	/** `null` while loading. */
	statistics: HomeStatisticsDto | null;
}) {
	const dispatch = useAppDispatch();
	const navigate = useNavigate();
	// Unset follows the current year, also past New Year's midnight.
	const [pickedYear, setPickedYear] = useState<number | null>(null);
	const thisYear = dayjs().year();
	const year = pickedYear ?? thisYear;
	const dailyActivity = statistics?.dailyActivity ?? [];
	const firstYear = dailyActivity.length
		? dayjs(dailyActivity[0].date).year()
		: thisYear;
	const habit = statistics?.studyHabit;

	function openBrowserWith(filters: ElementFilter[]) {
		dispatch(browserOpenedWith(filters));
		void navigate(paths.browser());
	}

	const openReviewedOn = (date: string) =>
		openBrowserWith([onDay("reviewedDate", date)]);

	// Suspended elements keep their due date, but the forecast leaves them out.
	const openDueOn = (date: string) =>
		openBrowserWith([
			onDay("dueDate", date),
			{
				id: crypto.randomUUID(),
				field: "status",
				operator: "isAnyOf",
				statuses: ["active"],
			},
		]);

	const showYear = (next: number) =>
		setPickedYear(next === thisYear ? null : next);

	return (
		<Paper withBorder p="md">
			<Stack gap="sm">
				<Group justify="space-between" wrap="nowrap">
					<Title order={3} size="h5">
						Study activity
					</Title>
					<Group gap="xs" wrap="nowrap">
						<AppTooltip label="Previous year">
							<ActionIcon
								variant="default"
								aria-label="Previous year"
								disabled={year <= firstYear}
								onClick={() => showYear(year - 1)}>
								<PreviousYearIcon size={16} />
							</ActionIcon>
						</AppTooltip>
						<Text size="sm" aria-live="polite">
							{year}
						</Text>
						<AppTooltip label="Next year">
							<ActionIcon
								variant="default"
								aria-label="Next year"
								disabled={year > thisYear}
								onClick={() => showYear(year + 1)}>
								<NextYearIcon size={16} />
							</ActionIcon>
						</AppTooltip>
					</Group>
				</Group>
				<ActivityHeatmap
					year={year}
					dailyActivity={dailyActivity}
					dailyForecast={statistics?.dailyForecast ?? []}
					onOpenReviewed={openReviewedOn}
					onOpenDue={openDueOn}
				/>
				{/* Three don't fit in the narrowest panes, or on a zoomed-in phone. */}
				<SimpleGrid
					type="container"
					cols={{ base: 1, "280px": 3 }}
					spacing="xs"
					mt="xs">
					<Statistic
						label="Days studied"
						value={habit && `${habit.daysStudiedPercent}%`}
					/>
					<Statistic
						label="Longest streak"
						value={habit && formatDays(habit.longestStreakDays)}
					/>
					<Statistic
						label="Current streak"
						value={habit && formatDays(habit.currentStreakDays)}
					/>
				</SimpleGrid>
			</Stack>
		</Paper>
	);
}

function onDay(field: DateFilter["field"], date: string): DateFilter {
	return {
		id: crypto.randomUUID(),
		field,
		operator: "on",
		days: null,
		from: date,
		to: null,
	};
}

function formatDays(days: number): string {
	return `${days.toLocaleString()} ${days === 1 ? "day" : "days"}`;
}
