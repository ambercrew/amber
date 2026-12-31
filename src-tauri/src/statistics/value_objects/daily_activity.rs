use chrono::NaiveDate;

/// Caps a single review's time so an element left open overnight doesn't count as study.
pub const MAX_COUNTED_REVIEW_DURATION_MS: u64 = 60 * 60 * 1000;

/// Reviews done and time spent studying on one local calendar day.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DailyActivity {
    pub date: NaiveDate,
    pub reviews: u32,
    pub duration_ms: u64,
}
