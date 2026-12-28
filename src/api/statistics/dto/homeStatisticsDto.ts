export interface DailyActivityDto {
	date: string;
	reviews: number;
	durationMs: number;
}

export interface DailyForecastDto {
	date: string;
	reviews: number;
}

/** Over the whole history; today counts only once it has a review. */
export interface StudyHabitDto {
	/** Share of the days since the first review. */
	daysStudiedPercent: number;
	longestStreakDays: number;
	currentStreakDays: number;
}

export interface HomeStatisticsDto {
	/** Distinct learning assets reviewed today; likewise for extracts and cards. */
	learningAssetCount: number;
	extractCount: number;
	cardCount: number;
	todayStudyDurationMs: number;
	studyHabit: StudyHabitDto;
	/** Every day with a review, oldest first. */
	dailyActivity: DailyActivityDto[];
	/** Until the end of next year. */
	dailyForecast: DailyForecastDto[];
}
