import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import { HomeStatisticsDto } from "../../../../api/statistics/dto/homeStatisticsDto";
import ActivityHeatmap from "../../../../features/ElementViewer/HomeStatistics/ActivityHeatmap";
import StudyActivity from "../../../../features/ElementViewer/HomeStatistics/StudyActivity";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";

vi.mock(
	import("../../../../features/ElementViewer/HomeStatistics/ActivityHeatmap"),
	() => ({ default: vi.fn(() => <></>) }),
);

const thisYear = dayjs().year();

const STATISTICS: HomeStatisticsDto = {
	learningAssetCount: 0,
	extractCount: 0,
	cardCount: 0,
	todayStudyDurationMs: 0,
	studyHabit: {
		daysStudiedPercent: 87,
		longestStreakDays: 40,
		currentStreakDays: 1,
	},
	dailyActivity: [
		{ date: `${thisYear - 1}-05-01`, reviews: 3, durationMs: 1000 },
	],
	dailyForecast: [],
};

const shownYear = () => vi.mocked(ActivityHeatmap).mock.lastCall?.[0].year;

describe("StudyActivity", () => {
	it("Should show the days studied and both streaks when the statistics loaded", () => {
		// Arrange & Act

		renderWithProviders(<StudyActivity statistics={STATISTICS} />);

		// Assert

		expect(screen.getByText("87%")).toBeInTheDocument();
		expect(screen.getByText("40 days")).toBeInTheDocument();
		expect(screen.getByText("1 day")).toBeInTheDocument();
	});

	it("Should start at this year when opened", () => {
		// Arrange & Act

		renderWithProviders(<StudyActivity statistics={STATISTICS} />);

		// Assert

		expect(shownYear()).toBe(thisYear);
	});

	it("Should stop one year ahead when going forward", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<StudyActivity statistics={STATISTICS} />);
		const next = screen.getByRole("button", { name: "Next year" });

		// Act

		await user.click(next);

		// Assert

		expect(shownYear()).toBe(thisYear + 1);
		expect(next).toBeDisabled();
	});

	it("Should stop at the year of the first review when going back", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<StudyActivity statistics={STATISTICS} />);
		const previous = screen.getByRole("button", { name: "Previous year" });

		// Act

		await user.click(previous);

		// Assert

		expect(shownYear()).toBe(thisYear - 1);
		expect(previous).toBeDisabled();
	});

	it("Should open the Browser with the day's reviewed elements when a day is opened", () => {
		// Arrange

		const { store } = renderWithProviders(
			<StudyActivity statistics={STATISTICS} />,
		);

		// Act

		act(() =>
			vi
				.mocked(ActivityHeatmap)
				.mock.lastCall?.[0].onOpenReviewed("2026-03-14"),
		);

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/browser",
		);
		expect(store.getState().elementsBrowser.filters).toEqual([
			expect.objectContaining({
				field: "reviewedDate",
				operator: "on",
				from: "2026-03-14",
			}),
		]);
	});

	it("Should open the Browser with the day's active due elements when a due day is opened", () => {
		// Arrange

		const { store } = renderWithProviders(
			<StudyActivity statistics={STATISTICS} />,
		);

		// Act

		act(() =>
			vi
				.mocked(ActivityHeatmap)
				.mock.lastCall?.[0].onOpenDue("2026-03-14"),
		);

		// Assert

		expect(store.getState().elementsBrowser.filters).toEqual([
			expect.objectContaining({
				field: "dueDate",
				operator: "on",
				from: "2026-03-14",
			}),
			expect.objectContaining({ field: "status", statuses: ["active"] }),
		]);
	});
});
