use crate::statistics::value_objects::daily_activity::DailyActivity;
use crate::statistics::value_objects::daily_forecast::DailyForecast;
use crate::statistics::value_objects::element_counts::ElementCounts;
use crate::statistics::value_objects::study_habit::StudyHabit;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HomeStatistics {
    pub element_counts: ElementCounts,
    pub today_study_duration_ms: u64,
    pub study_habit: StudyHabit,
    /// Every day with at least one review, oldest first.
    pub daily_activity: Vec<DailyActivity>,
    /// Only future days with at least one due review, soonest first, until the end of next year.
    pub daily_forecast: Vec<DailyForecast>,
}
