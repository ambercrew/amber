use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};

use crate::elements::value_objects::element_id::ElementId;
use crate::study::services::due_spreading_service::DueSpreadPlan;
use crate::study::value_objects::spread_due::SpreadDue;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewDueSpreadRequestDto {
    pub element_ids: Vec<ElementId>,
    pub days: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpreadDueDatesRequestDto {
    pub element_ids: Vec<ElementId>,
    /// The user's local date.
    pub first_day: NaiveDate,
    pub days: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DueSpreadPlanResponseDto {
    pub count: usize,
    pub skipped: usize,
    pub least_per_day: usize,
    pub most_per_day: usize,
}

impl From<DueSpreadPlan> for DueSpreadPlanResponseDto {
    fn from(plan: DueSpreadPlan) -> Self {
        Self {
            count: plan.count,
            skipped: plan.skipped,
            least_per_day: plan.least_per_day,
            most_per_day: plan.most_per_day,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoDueSpreadRequestDto {
    pub spread_dues: Vec<SpreadDueDto>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpreadDueDto {
    pub element_id: ElementId,
    pub previous: DateTime<Utc>,
    pub spread: DateTime<Utc>,
}

impl From<SpreadDueDto> for SpreadDue {
    fn from(dto: SpreadDueDto) -> Self {
        Self {
            element_id: dto.element_id,
            previous: dto.previous,
            spread: dto.spread,
        }
    }
}

impl From<SpreadDue> for SpreadDueDto {
    fn from(due: SpreadDue) -> Self {
        Self {
            element_id: due.element_id,
            previous: due.previous,
            spread: due.spread,
        }
    }
}
