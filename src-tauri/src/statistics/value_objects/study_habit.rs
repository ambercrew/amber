use chrono::NaiveDate;

use crate::statistics::value_objects::daily_activity::DailyActivity;

/// How regularly the user studies, over all their history. A day is studied once it has a review; today
/// counts only then, as it isn't over yet.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct StudyHabit {
    /// Share of the days since the first review, rounded down so only a full record shows 100.
    pub days_studied_percent: u32,
    pub longest_streak_days: u32,
    pub current_streak_days: u32,
}

impl StudyHabit {
    /// `daily_activity` holds each studied day once, oldest first.
    pub fn from_activity(daily_activity: &[DailyActivity], today: NaiveDate) -> Self {
        let (Some(first), Some(last)) = (daily_activity.first(), daily_activity.last()) else {
            return Self::default();
        };
        let mut streaks = daily_activity
            .chunk_by(|day, next| day.date.succ_opt() == Some(next.date))
            .map(<[_]>::len);
        let longest_streak = streaks.clone().max().unwrap_or(0);
        let is_streak_running = last.date.succ_opt() >= Some(today);
        let current_streak = streaks
            .next_back()
            .filter(|_| is_streak_running)
            .unwrap_or(0);

        let days_before_today = (today - first.date).num_days();
        let days = days_before_today + i64::from(last.date >= today);
        let days_studied = i64::try_from(daily_activity.len()).unwrap_or(i64::MAX);

        Self {
            days_studied_percent: u32::try_from(days_studied * 100 / days.max(1)).unwrap_or(0),
            longest_streak_days: u32::try_from(longest_streak).unwrap_or(u32::MAX),
            current_streak_days: u32::try_from(current_streak).unwrap_or(u32::MAX),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn habit(dates: &[&str]) -> StudyHabit {
        let daily_activity: Vec<_> = dates
            .iter()
            .map(|date| DailyActivity {
                date: date.parse().unwrap(),
                reviews: 1,
                duration_ms: 1_000,
            })
            .collect();
        StudyHabit::from_activity(&daily_activity, "2026-03-02".parse().unwrap())
    }

    #[test]
    fn from_activity_studied_today_counts_streak_back_to_the_last_gap() {
        // Arrange

        let dates = ["2026-02-26", "2026-02-28", "2026-03-01", "2026-03-02"];

        // Act

        let actual = habit(&dates);

        // Assert

        assert_eq!(3, actual.current_streak_days);
        assert_eq!(3, actual.longest_streak_days);
        assert_eq!(80, actual.days_studied_percent);
    }

    #[test]
    fn from_activity_not_studied_yet_today_leaves_today_out() {
        // Arrange

        let dates = ["2026-02-28", "2026-03-01"];

        // Act

        let actual = habit(&dates);

        // Assert

        assert_eq!(2, actual.current_streak_days);
        assert_eq!(100, actual.days_studied_percent);
    }

    #[test]
    fn from_activity_yesterday_missed_ends_current_streak_and_keeps_longest() {
        // Arrange

        let dates = ["2026-02-20", "2026-02-21", "2026-02-22", "2026-02-28"];

        // Act

        let actual = habit(&dates);

        // Assert

        assert_eq!(0, actual.current_streak_days);
        assert_eq!(3, actual.longest_streak_days);
        assert_eq!(40, actual.days_studied_percent);
    }

    #[test]
    fn from_activity_no_reviews_returns_zeros() {
        // Arrange

        let dates = [];

        // Act

        let actual = habit(&dates);

        // Assert

        assert_eq!(StudyHabit::default(), actual);
    }
}
