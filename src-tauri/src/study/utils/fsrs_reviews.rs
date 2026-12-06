use chrono::{DateTime, Utc};
use fsrs::FSRSReview;

use crate::study::entities::card_review_log::CardReviewLog;
use crate::study::value_objects::fsrs_version::FsrsVersion;
use crate::study::value_objects::rating::Rating;

/// `delta_t` is the time since the previous review (0 for the first), counted as ts-fsrs's scheduler
/// counts it: in UTC calendar days for FSRS-6, in fractional days for FSRS-7.
pub fn to_fsrs_reviews(card_logs: &[CardReviewLog], version: FsrsVersion) -> Vec<FSRSReview> {
    let mut previous: Option<DateTime<Utc>> = None;
    card_logs
        .iter()
        .map(|log| {
            let delta_t = previous.map_or(0.0, |previous| {
                elapsed_days(previous, log.reviewed_at, version)
            });
            previous = Some(log.reviewed_at);
            FSRSReview {
                rating: fsrs_rating(log.rating),
                delta_t,
            }
        })
        .collect()
}

fn elapsed_days(from: DateTime<Utc>, to: DateTime<Utc>, version: FsrsVersion) -> f32 {
    let days = match version {
        FsrsVersion::Fsrs6 => (to.date_naive() - from.date_naive()).num_days() as f64,
        FsrsVersion::Fsrs7 => (to - from).num_milliseconds() as f64 / MILLISECONDS_PER_DAY,
    };
    days.max(0.0) as f32
}

const MILLISECONDS_PER_DAY: f64 = 86_400_000.0;

fn fsrs_rating(rating: Rating) -> u32 {
    match rating {
        Rating::Again => 1,
        Rating::Hard => 2,
        Rating::Good => 3,
        Rating::Easy => 4,
    }
}
