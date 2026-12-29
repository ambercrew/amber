use chrono::{DateTime, Days, Utc};

use crate::common::utils::day_boundary::{local_date, start_of_day_utc, start_of_today_utc};

/// Which elements a study queue takes in, by when they're due.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DueWindow {
    /// Everything due by now is in.
    pub now: DateTime<Utc>,
    /// Elements due later but before this are in too, unless they're new cards or were studied today.
    pub ahead_until: Option<DateTime<Utc>>,
    pub start_of_today: DateTime<Utc>,
}

impl DueWindow {
    pub fn new(now: DateTime<Utc>, days_ahead: Option<u32>) -> DueWindow {
        DueWindow {
            now,
            ahead_until: days_ahead.map(|days| end_of_day_ahead(now, days)),
            start_of_today: start_of_today_utc(),
        }
    }
}

/// The end of the day `days` after `now`'s, before which an element has to be due.
fn end_of_day_ahead(now: DateTime<Utc>, days: u32) -> DateTime<Utc> {
    start_of_day_utc(local_date(now) + Days::new(u64::from(days) + 1))
}
