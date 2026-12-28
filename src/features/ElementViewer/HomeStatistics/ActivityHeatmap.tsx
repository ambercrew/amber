import { Heatmap } from "@mantine/charts";
import { Button, Group, Stack, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import dayjs from "dayjs";
import { formatDate } from "../../../utils/formatDate";
import { ComponentProps, useState } from "react";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import {
	DailyActivityDto,
	DailyForecastDto,
} from "../../../api/statistics/dto/homeStatisticsDto";
import { formatStudyDuration } from "../../../utils/formatStudyDuration";
import { heatmapLevel } from "../../../utils/heatmapLevel";
import { heatmapYearLayout } from "../../../utils/heatmapRectSize";

/** Strength of each heatmap shade, lightest first; any length works. */
const SHADE_PERCENTS = [20, 30, 40, 50, 60, 70, 80, 90, 100];

/** Shades of `color` mixed into the empty-day fill, so even the lightest stands
 * out from an empty day (mixing with transparent would sink toward the page). */
function shadesOf(color: string): string[] {
	return SHADE_PERCENTS.map(
		percent =>
			`color-mix(in srgb, ${color} ${percent}%, var(--heatmap-empty-rect-bg))`,
	);
}

const HEATMAP_COLORS = shadesOf("var(--mantine-primary-color-filled)");

// Gray shades for reviews due on future days, like Anki's forecast.
const FORECAST_COLORS = shadesOf("var(--mantine-color-dimmed)");

const HEATMAP_GAP = 3;

const TODAY_OUTLINE = {
	stroke: "var(--mantine-color-text)",
	strokeWidth: 1.5,
};

/** Below this the squares get too small to hover, so the heatmap wraps instead. */
const MIN_HEATMAP_RECT_SIZE = 8;

/** Fixed to the window, as a tooltip past its edge would otherwise make the page scroll for a moment. */
const TOOLTIP_PROPS = { style: { position: "fixed" } } as const;

const TAPPED_OUTLINE = { ...TODAY_OUTLINE, strokeWidth: 3 };

/** A year's daily reviews, with future days shaded by reviews due; wraps
 * into rows of whole months when the squares would get too small. */
export default function ActivityHeatmap({
	year,
	dailyActivity,
	dailyForecast,
	onOpenReviewed,
	onOpenDue,
}: {
	year: number;
	dailyActivity: DailyActivityDto[];
	dailyForecast: DailyForecastDto[];
	/** Called with the `YYYY-MM-DD` of a day with reviews. */
	onOpenReviewed: (date: string) => void;
	/** Called with the `YYYY-MM-DD` of a day with reviews due. */
	onOpenDue: (date: string) => void;
}) {
	const coarsePointer = useIsCoarsePointer();
	const [tappedDate, setTappedDate] = useState<string | null>(null);
	const { ref, width } = useElementSize();
	const { rows, rectSize } = heatmapYearLayout(
		year,
		width,
		HEATMAP_GAP,
		MIN_HEATMAP_RECT_SIZE,
	);
	// Shades compare the days of this year only, so a busier one doesn't pale it.
	const isShown = ({ date }: { date: string }) => date.startsWith(`${year}-`);
	const data = Object.fromEntries(
		dailyActivity.filter(isShown).map(day => [day.date, day.reviews]),
	);
	const activityByDate = new Map(dailyActivity.map(day => [day.date, day]));
	const forecastByDate = new Map(
		dailyForecast.filter(isShown).map(day => [day.date, day.reviews]),
	);
	const today = dayjs().format("YYYY-MM-DD");
	const maxActivity = Math.max(0, ...Object.values(data));
	const maxForecast = Math.max(0, ...forecastByDate.values());

	const dayLabel = (date: string) =>
		dayjs(date).isAfter(dayjs(), "day")
			? forecastLabel(date, forecastByDate.get(date))
			: activityLabel(date, activityByDate.get(date));
	const canOpen = (date: string) => date in data || forecastByDate.has(date);
	const openDay = (date: string) =>
		date in data ? onOpenReviewed(date) : onOpenDue(date);
	const shownTappedDate =
		tappedDate && isShown({ date: tappedDate }) ? tappedDate : null;

	return (
		<Stack ref={ref} gap="xs" style={{ overflowX: "auto" }}>
			{width > 0 &&
				rows.map(row => (
					<Heatmap
						key={row.startDate}
						data={data}
						// Scale from 0 like the forecast; Mantine's default starts at the least active day.
						domain={[0, maxActivity]}
						startDate={row.startDate}
						endDate={row.endDate}
						rectSize={rectSize}
						gap={HEATMAP_GAP}
						rectRadius={2}
						colors={HEATMAP_COLORS}
						withOutsideDates={false}
						withMonthLabels
						withWeekdayLabels
						withTooltip={!coarsePointer}
						tooltipProps={TOOLTIP_PROPS}
						getRectProps={({ date }) => {
							const props: ComponentProps<"rect"> = {
								...(date === today && TODAY_OUTLINE),
								...(date === shownTappedDate && TAPPED_OUTLINE),
							};
							if (coarsePointer)
								props.onClick = () => setTappedDate(date);
							else if (canOpen(date)) {
								props.cursor = "pointer";
								props.onClick = () => openDay(date);
							}
							const due = forecastByDate.get(date);
							if (!due || date in data) return props;
							const level = heatmapLevel(
								due,
								maxForecast,
								FORECAST_COLORS.length,
							);
							// Clearing data-empty lets the fill win over the empty-day style.
							return {
								...props,
								fill: FORECAST_COLORS[level],
								"data-empty": undefined,
							} as ComponentProps<"rect">;
						}}
						getTooltipLabel={({ date }) => dayLabel(date)}
					/>
				))}
			{/* Touch has no hover for a tooltip, and the squares are too small to be buttons. */}
			{coarsePointer && (
				<Group justify="space-between" wrap="nowrap" gap="xs">
					<Text size="xs" c="dimmed">
						{shownTappedDate
							? dayLabel(shownTappedDate)
							: "Tap a day to see its reviews."}
					</Text>
					{/* Always there, so the page doesn't move when a day is tapped. */}
					<Button
						variant="default"
						size="compact-sm"
						style={{ flexShrink: 0 }}
						disabled={!shownTappedDate || !canOpen(shownTappedDate)}
						onClick={() =>
							shownTappedDate && openDay(shownTappedDate)
						}>
						Show
					</Button>
				</Group>
			)}
		</Stack>
	);
}

function activityLabel(
	date: string,
	day: DailyActivityDto | undefined,
): string {
	const formattedDate = formatDate(date);
	// Today always shows its study time, even before any review.
	const isToday = dayjs(date).isSame(dayjs(), "day");
	if (!day && !isToday) return `${formattedDate} – No reviews`;

	const count = day?.reviews ?? 0;
	const reviews = `${count} review${count === 1 ? "" : "s"}`;
	return `${formattedDate} – ${reviews}, ${formatStudyDuration(day?.durationMs ?? 0)}`;
}

function forecastLabel(date: string, due: number | undefined): string {
	const formattedDate = formatDate(date);
	if (!due) return `${formattedDate} – No reviews due`;
	return `${formattedDate} – ${due} review${due === 1 ? "" : "s"} due`;
}
