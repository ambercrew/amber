use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::elements::services::priority_service::PriorityInfo;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::value_objects::element_status::ElementStatus;

#[derive(Debug, Clone, PartialEq)]
pub struct ElementSearchResult {
    pub element_id: ElementId,
    pub name: String,
    pub priority: PriorityInfo,
    pub due: Option<DateTime<Utc>>,
    pub tags: Vec<String>,
    /// `None` for folders.
    pub status: Option<ElementStatus>,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub last_reviewed: Option<DateTime<Utc>>,
    /// Cards only.
    pub lapses: Option<i64>,
    pub bibliographical_source_id: Option<Uuid>,
    /// The profile in effect, resolved only when a search asks for it.
    pub effective_study_profile_id: Option<Uuid>,
}
