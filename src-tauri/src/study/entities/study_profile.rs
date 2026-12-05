use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::elements::value_objects::element_id::ElementId;
use crate::study::value_objects::leech_action::LeechAction;
use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
use crate::study::value_objects::reading_schedule::ReadingSchedule;
use crate::study::value_objects::step_unit::StepUnit;

/// Anki's and ts-fsrs's default maximum interval: 100 years, so FSRS alone decides.
/// The frontend's `profileFormValues.ts` and migration 0019 mirror it.
pub const DEFAULT_MAXIMUM_INTERVAL_DAYS: u32 = 36500;

/// The largest maximum interval a profile may set, as in Anki.
pub const MAX_MAXIMUM_INTERVAL_DAYS: u32 = 36500;

/// Anki's defaults; the frontend's `profileFormValues.ts` and migration 0019 mirror them.
pub const DEFAULT_NEW_CARDS_PER_DAY: u32 = 20;
pub const DEFAULT_LEECH_THRESHOLD: u32 = 8;

/// On unlike Anki, as cloze and occlusion siblings from one extract often give each other away.
/// The frontend's `profileFormValues.ts` and migration 0019 mirror it.
pub const DEFAULT_BURY_NEW_SIBLINGS: bool = true;

pub const MAX_NEW_CARDS_PER_DAY: u32 = 9999;

/// Recall checkpoints at H2 or higher, 600+ words apart: about one per three minutes of reading.
pub const DEFAULT_RECALL_ENABLED: bool = true;
pub const DEFAULT_RECALL_HEADING_LEVEL: u8 = 2;
pub const DEFAULT_RECALL_MIN_WORDS: u32 = 600;
pub const MAX_RECALL_HEADING_LEVEL: u8 = 6;
pub const MAX_RECALL_MIN_WORDS: u32 = 10_000;
pub const MAX_LEECH_THRESHOLD: u32 = 99;

/// Bounds a reading schedule's multiplier so one pass can't overflow chrono's date range.
/// The frontend's `profileFormValues.ts` mirrors it.
pub const MAX_INTERVAL_MULTIPLIER: f32 = 100.0;

#[derive(Debug, Clone, PartialEq)]
pub struct StudyProfile {
    pub id: Uuid,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub name: String,
    pub is_default: bool,
    // FSRS (cards)
    pub desired_retention: f32,
    pub fsrs_params: Option<Vec<f32>>,
    /// Same-day step intervals a new card repeats before entering the
    /// long-term review schedule. `None` means "use ts-fsrs's own defaults".
    pub learning_steps: Option<Vec<StepUnit>>,
    /// Same-day step intervals a lapsed (`Again`-rated) review card repeats
    /// before returning to the long-term review schedule.
    pub relearning_steps: Option<Vec<StepUnit>>,
    /// The longest interval a card can be scheduled for, as Anki's maximum interval.
    pub maximum_interval_days: u32,
    /// How many cards never reviewed may enter the queue per day; 0 lets none in.
    pub new_cards_per_day: u32,
    /// Lapses at which a card becomes a leech, flagged again every half of it after; 0 turns it off.
    pub leech_threshold: u32,
    pub leech_action: LeechAction,
    /// Days added to "today" to compute a new card's first due date, as `ReadingSchedule` does
    /// for learning assets and extracts.
    pub card_initial_interval_days: f32,
    /// Whether a new or review card waits for tomorrow once a sibling (same image occlusion or
    /// parent extract) was reviewed today or is ahead of it in the queue, as Anki's bury siblings.
    pub bury_new_siblings: bool,
    pub bury_review_siblings: bool,
    // Incremental reading
    pub learning_asset_schedule: ReadingSchedule,
    pub extract_schedule: ReadingSchedule,
    /// Where elements created under this profile land in the priority queue.
    pub priority_inheritance_policy: PriorityInheritancePolicy,
    // Recall checkpoints (learning assets)
    /// Whether the reader is asked to recall each section of a learning asset after reading it.
    pub recall_enabled: bool,
    /// The heading level that starts a section: a heading at this level or above ends the one before.
    pub recall_heading_level: u8,
    /// The fewest words between checkpoints; shorter sections join the next.
    pub recall_min_words: u32,
}

impl StudyProfile {
    /// The extract schedule for an extract, the learning asset one for anything else.
    pub fn reading_schedule(&self, element_id: ElementId) -> ReadingSchedule {
        match element_id {
            ElementId::Extract(_) => self.extract_schedule,
            _ => self.learning_asset_schedule,
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use uuid::Uuid;

    use super::*;

    fn make_profile() -> StudyProfile {
        StudyProfile {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            modified_at: Utc::now(),
            name: "test".into(),
            is_default: false,
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            maximum_interval_days: DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: DEFAULT_LEECH_THRESHOLD,
            leech_action: LeechAction::TagOnly,
            card_initial_interval_days: 1.0,
            bury_new_siblings: DEFAULT_BURY_NEW_SIBLINGS,
            bury_review_siblings: false,
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule {
                initial_interval_days: 5.0,
                ..ReadingSchedule::EXTRACT_DEFAULT
            },
            priority_inheritance_policy: PriorityInheritancePolicy::default(),
            recall_enabled: DEFAULT_RECALL_ENABLED,
            recall_heading_level: DEFAULT_RECALL_HEADING_LEVEL,
            recall_min_words: DEFAULT_RECALL_MIN_WORDS,
        }
    }

    #[test]
    fn reading_schedule_extract_returns_extract_schedule() {
        // Arrange

        let profile = make_profile();

        // Act

        let actual = profile.reading_schedule(ElementId::Extract(Uuid::new_v4()));

        // Assert

        assert_eq!(profile.extract_schedule, actual);
    }

    #[test]
    fn reading_schedule_learning_asset_returns_learning_asset_schedule() {
        // Arrange

        let profile = make_profile();

        // Act

        let actual = profile.reading_schedule(ElementId::LearningAsset(Uuid::new_v4()));

        // Assert

        assert_eq!(profile.learning_asset_schedule, actual);
    }
}
