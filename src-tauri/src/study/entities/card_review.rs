use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::common::utils::day_boundary::due_in_days;
use crate::study::entities::study_profile::StudyProfile;
use crate::study::value_objects::card_state::CardState;

#[derive(Debug, Clone, PartialEq)]
pub struct CardReview {
    pub card_id: Uuid,
    pub due: DateTime<Utc>,
    pub stability: f32,
    /// FSRS-7's fast memory trace; equal to `stability` for a card scheduled with FSRS-6.
    pub stability_fast: f32,
    pub difficulty: f32,
    pub reps: u32,
    pub lapses: u32,
    pub state: CardState,
    pub last_reviewed: Option<DateTime<Utc>>,
    pub scheduled_days: u32,
    pub learning_steps: u32,
}

impl CardReview {
    pub fn new_for_profile(card_id: Uuid, profile: &StudyProfile) -> CardReview {
        CardReview {
            card_id,
            due: due_in_days(profile.card_initial_interval_days),
            stability: 0.0,
            stability_fast: 0.0,
            difficulty: 0.0,
            reps: 0,
            lapses: 0,
            state: CardState::New,
            last_reviewed: None,
            scheduled_days: 0,
            learning_steps: 0,
        }
    }
}
