use serde::{Deserialize, Serialize};

use crate::elements::services::priority_service::PriorityInfo;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::priority_target::PriorityTarget;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvePriorityRequestDto {
    /// `None` for an element not created yet.
    pub element_id: Option<ElementId>,
    pub target: PriorityTarget,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedPriorityResponseDto {
    /// 1-based position among `total`; 1 is the very front of the queue.
    pub position: i64,
    pub total: i64,
    pub percentile: f64,
    /// The percentile gap between two adjacent positions.
    pub percentile_step: f64,
}

impl From<PriorityInfo> for ResolvedPriorityResponseDto {
    fn from(info: PriorityInfo) -> Self {
        ResolvedPriorityResponseDto {
            position: info.position,
            total: info.total,
            percentile: info.percentile,
            percentile_step: info.percentile_step(),
        }
    }
}
