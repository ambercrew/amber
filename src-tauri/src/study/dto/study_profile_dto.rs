use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::elements::value_objects::element_id::ElementId;
use crate::study::entities::study_profile::StudyProfile;
use crate::study::services::fsrs_optimization_service::FsrsOptimization;
use crate::study::services::profile_resolution_service::{EffectiveProfile, ProfileSource};
use crate::study::services::study_profile_service::StudyProfileFields;
use crate::study::value_objects::fsrs_version::FsrsVersion;
use crate::study::value_objects::leech_action::LeechAction;
use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
use crate::study::value_objects::step_unit::StepUnit;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StudyProfileResponseDto {
    pub id: Uuid,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub name: String,
    pub is_default: bool,
    pub desired_retention: f32,
    pub fsrs_params: Vec<f32>,
    pub learning_steps: Vec<StepUnit>,
    pub relearning_steps: Vec<StepUnit>,
    pub initial_interval_multiplier: f32,
    pub initial_interval_days: f32,
    pub min_interval_days: f32,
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

/// ts-fsrs's own default steps, so a profile without its own reports what the scheduler
/// would fall back to.
fn default_learning_steps() -> Vec<StepUnit> {
    ["1m", "10m"]
        .into_iter()
        .map(|value| StepUnit::try_from(value.to_string()).expect("valid default step"))
        .collect()
}

fn default_relearning_steps() -> Vec<StepUnit> {
    ["10m"]
        .into_iter()
        .map(|value| StepUnit::try_from(value.to_string()).expect("valid default step"))
        .collect()
}

impl From<StudyProfile> for StudyProfileResponseDto {
    fn from(profile: StudyProfile) -> Self {
        StudyProfileResponseDto {
            id: profile.id,
            created_at: profile.created_at,
            modified_at: profile.modified_at,
            name: profile.name,
            is_default: profile.is_default,
            desired_retention: profile.desired_retention,
            // A profile saved without weights predates FSRS-7, so it keeps scheduling with FSRS-6.
            fsrs_params: profile
                .fsrs_params
                .unwrap_or_else(|| FsrsVersion::Fsrs6.default_params()),
            learning_steps: profile
                .learning_steps
                .unwrap_or_else(default_learning_steps),
            relearning_steps: profile
                .relearning_steps
                .unwrap_or_else(default_relearning_steps),
            initial_interval_multiplier: profile.initial_interval_multiplier,
            initial_interval_days: profile.initial_interval_days,
            min_interval_days: profile.min_interval_days,
            maximum_interval_days: profile.maximum_interval_days,
            new_cards_per_day: profile.new_cards_per_day,
            leech_threshold: profile.leech_threshold,
            leech_action: profile.leech_action,
            card_initial_interval_days: profile.card_initial_interval_days,
            bury_new_siblings: profile.bury_new_siblings,
            bury_review_siblings: profile.bury_review_siblings,
            priority_inheritance_policy: profile.priority_inheritance_policy,
            recall_enabled: profile.recall_enabled,
            recall_heading_level: profile.recall_heading_level,
            recall_min_words: profile.recall_min_words,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyProfileRequestDto {
    pub name: String,
    pub desired_retention: f32,
    pub fsrs_params: Vec<f32>,
    /// Empty means no steps: cards go straight to FSRS's long-term schedule.
    pub learning_steps: Vec<StepUnit>,
    /// Empty means no steps: lapsed cards go straight back to FSRS's long-term schedule.
    pub relearning_steps: Vec<StepUnit>,
    pub initial_interval_multiplier: f32,
    pub initial_interval_days: f32,
    pub min_interval_days: f32,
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

impl From<StudyProfileRequestDto> for StudyProfileFields {
    fn from(dto: StudyProfileRequestDto) -> Self {
        StudyProfileFields {
            name: dto.name,
            desired_retention: dto.desired_retention,
            fsrs_params: Some(dto.fsrs_params),
            learning_steps: Some(dto.learning_steps),
            relearning_steps: Some(dto.relearning_steps),
            initial_interval_multiplier: dto.initial_interval_multiplier,
            initial_interval_days: dto.initial_interval_days,
            min_interval_days: dto.min_interval_days,
            maximum_interval_days: dto.maximum_interval_days,
            new_cards_per_day: dto.new_cards_per_day,
            leech_threshold: dto.leech_threshold,
            leech_action: dto.leech_action,
            card_initial_interval_days: dto.card_initial_interval_days,
            bury_new_siblings: dto.bury_new_siblings,
            bury_review_siblings: dto.bury_review_siblings,
            priority_inheritance_policy: dto.priority_inheritance_policy,
            recall_enabled: dto.recall_enabled,
            recall_heading_level: dto.recall_heading_level,
            recall_min_words: dto.recall_min_words,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectiveProfileResponseDto {
    pub profile: StudyProfileResponseDto,
    pub source: &'static str,
    pub inherited_from: Option<ElementId>,
}

impl From<EffectiveProfile> for EffectiveProfileResponseDto {
    fn from(effective: EffectiveProfile) -> Self {
        let (source, inherited_from) = match effective.source {
            ProfileSource::Direct => ("direct", None),
            ProfileSource::Inherited { from } => ("inherited", Some(from)),
            ProfileSource::Default => ("default", None),
        };
        EffectiveProfileResponseDto {
            profile: effective.profile.into(),
            source,
            inherited_from,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizedFsrsParamsResponseDto {
    pub fsrs_params: Vec<f32>,
    pub review_count: usize,
}

impl From<FsrsOptimization> for OptimizedFsrsParamsResponseDto {
    fn from(optimization: FsrsOptimization) -> Self {
        OptimizedFsrsParamsResponseDto {
            fsrs_params: optimization.params,
            review_count: optimization.review_count,
        }
    }
}
