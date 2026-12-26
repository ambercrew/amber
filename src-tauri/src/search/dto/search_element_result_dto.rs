use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

use crate::elements::dto::priority_info_dto::PriorityInfoResponseDto;
use crate::elements::value_objects::element_id::ElementId;
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::study::value_objects::element_status::ElementStatus;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchElementResultDto {
    #[serde(flatten)]
    pub element_id: ElementId,
    pub name: String,
    pub priority: PriorityInfoResponseDto,
    pub due: Option<DateTime<Utc>>,
    pub tags: Vec<String>,
    pub status: Option<ElementStatus>,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub last_reviewed: Option<DateTime<Utc>>,
    pub lapses: Option<i64>,
    pub bibliographical_source_id: Option<Uuid>,
    /// The profile in effect; `None` unless asked for with `includeStudyProfile`.
    pub study_profile_id: Option<Uuid>,
}

impl From<ElementSearchResult> for SearchElementResultDto {
    fn from(result: ElementSearchResult) -> Self {
        SearchElementResultDto {
            element_id: result.element_id,
            name: result.name,
            priority: result.priority.into(),
            due: result.due,
            tags: result.tags,
            status: result.status,
            created_at: result.created_at,
            modified_at: result.modified_at,
            last_reviewed: result.last_reviewed,
            lapses: result.lapses,
            bibliographical_source_id: result.bibliographical_source_id,
            study_profile_id: result.effective_study_profile_id,
        }
    }
}
