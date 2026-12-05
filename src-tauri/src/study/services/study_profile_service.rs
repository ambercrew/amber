use async_trait::async_trait;
use thiserror::Error;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::entities::study_profile::{
    MAX_INTERVAL_MULTIPLIER, MAX_LEECH_THRESHOLD, MAX_MAXIMUM_INTERVAL_DAYS, MAX_NEW_CARDS_PER_DAY,
    MAX_RECALL_HEADING_LEVEL, MAX_RECALL_MIN_WORDS, StudyProfile,
};
use crate::study::services::card_memory_state_service::CardMemoryStateError;
use crate::study::value_objects::leech_action::LeechAction;
use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
use crate::study::value_objects::reading_schedule::ReadingSchedule;
use crate::study::value_objects::step_unit::StepUnit;

/// Fields editable through the Profile modal. `is_default` is intentionally
/// excluded: default status only changes via `set_default`.
#[derive(Debug, Clone, PartialEq)]
pub struct StudyProfileFields {
    pub name: String,
    pub desired_retention: f32,
    /// `None` means "use FSRS-7's default weights" on create, or "leave
    /// unchanged" on update. Their count picks the FSRS version (`FsrsVersion`).
    pub fsrs_params: Option<Vec<f32>>,
    pub learning_steps: Option<Vec<StepUnit>>,
    pub relearning_steps: Option<Vec<StepUnit>>,
    pub learning_asset_schedule: ReadingSchedule,
    pub extract_schedule: ReadingSchedule,
    pub maximum_interval_days: u32,
    pub new_cards_per_day: u32,
    pub leech_threshold: u32,
    pub leech_action: LeechAction,
    pub card_initial_interval_days: f32,
    pub bury_new_siblings: bool,
    pub bury_review_siblings: bool,
    pub priority_inheritance_policy: PriorityInheritancePolicy,
    pub recall_enabled: bool,
    pub recall_heading_level: u8,
    pub recall_min_words: u32,
}

#[async_trait]
pub trait StudyProfileService: Send + Sync {
    async fn list_profiles(&self) -> Result<Vec<StudyProfile>, RepositoryError>;
    async fn create_profile(
        &self,
        fields: StudyProfileFields,
    ) -> Result<StudyProfile, StudyProfileServiceError>;
    /// Keeps the stored name, so a save can't undo a rename made since (see `rename_profile`). New
    /// weights rebuild the memory states of the cards using them, as do the changes below that move cards.
    async fn update_profile(
        &self,
        id: Uuid,
        fields: StudyProfileFields,
    ) -> Result<StudyProfile, StudyProfileServiceError>;
    /// Changes only the name, leaving the other fields as stored.
    async fn rename_profile(&self, id: Uuid, name: String)
    -> Result<StudyProfile, RepositoryError>;
    /// Its cards' memory states are rebuilt under the profile they fall back to.
    async fn delete_profile(&self, id: Uuid) -> Result<(), StudyProfileServiceError>;
    async fn clone_profile(&self, id: Uuid) -> Result<StudyProfile, RepositoryError>;

    /// One-way: makes `id` the default profile, clearing the flag on
    /// whichever profile held it before.
    async fn set_default_profile(&self, id: Uuid)
    -> Result<StudyProfile, StudyProfileServiceError>;

    /// Sets (`Some`) or clears (`None`, i.e. inherit from parent) the
    /// element's own study profile.
    async fn assign_profile(
        &self,
        element_id: ElementId,
        profile_id: Option<Uuid>,
    ) -> Result<(), StudyProfileServiceError>;

    /// Same as `assign_profile`, applied to every element in `element_ids`.
    async fn assign_profile_many(
        &self,
        element_ids: Vec<ElementId>,
        profile_id: Option<Uuid>,
    ) -> Result<(), StudyProfileServiceError>;
}

#[derive(Debug, Error)]
pub enum StudyProfileServiceError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),

    #[error(transparent)]
    MemoryStates(#[from] CardMemoryStateError),

    #[error("expected 21 (FSRS-6) or 34 (FSRS-7) FSRS parameters, got {actual}")]
    InvalidFsrsParamCount { actual: usize },

    #[error("expected a maximum interval from 1 to {MAX_MAXIMUM_INTERVAL_DAYS} days, got {actual}")]
    InvalidMaximumInterval { actual: u32 },

    #[error(
        "expected an initial interval from 0 to {MAX_MAXIMUM_INTERVAL_DAYS} days, got {actual}"
    )]
    InvalidInitialInterval { actual: f32 },

    #[error("expected a min interval from 0 to {MAX_MAXIMUM_INTERVAL_DAYS} days, got {actual}")]
    InvalidMinInterval { actual: f32 },

    #[error("expected an interval multiplier from 0 to {MAX_INTERVAL_MULTIPLIER}, got {actual}")]
    InvalidIntervalMultiplier { actual: f32 },

    #[error("expected at most {MAX_NEW_CARDS_PER_DAY} new cards per day, got {actual}")]
    InvalidNewCardsPerDay { actual: u32 },

    #[error("expected a leech threshold of at most {MAX_LEECH_THRESHOLD} lapses, got {actual}")]
    InvalidLeechThreshold { actual: u32 },

    #[error("expected a recall heading level from 1 to {MAX_RECALL_HEADING_LEVEL}, got {actual}")]
    InvalidRecallHeadingLevel { actual: u8 },

    #[error(
        "expected a shortest recall section of at most {MAX_RECALL_MIN_WORDS} words, got {actual}"
    )]
    InvalidRecallMinWords { actual: u32 },
}
