use serde::{Deserialize, Serialize};

use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::priority_placement::PriorityPlacement;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetElementPrioritiesRequestDto {
    pub placements: Vec<PriorityPlacementDto>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriorityPlacementDto {
    pub element_id: ElementId,
    /// 1-based position among all elements once every placement is made.
    pub position: i64,
}

impl From<PriorityPlacementDto> for PriorityPlacement {
    fn from(dto: PriorityPlacementDto) -> Self {
        PriorityPlacement {
            element_id: dto.element_id,
            position: dto.position,
        }
    }
}

impl From<PriorityPlacement> for PriorityPlacementDto {
    fn from(placement: PriorityPlacement) -> Self {
        PriorityPlacementDto {
            element_id: placement.element_id,
            position: placement.position,
        }
    }
}
