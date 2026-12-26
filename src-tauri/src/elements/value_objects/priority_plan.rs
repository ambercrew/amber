use crate::elements::services::priority_service::PriorityInfo;
use crate::elements::value_objects::element_id::ElementId;

/// Where a `PriorityChange` would put the elements.
#[derive(Debug, Clone, PartialEq)]
pub enum PriorityPlan {
    /// In their new order.
    Fits(Vec<PlannedPriority>),
    /// The range has fewer positions than elements; `from` to `to` is the smallest near it that fits them.
    TooNarrow { from: f64, to: f64 },
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlannedPriority {
    pub element_id: ElementId,
    pub before: PriorityInfo,
    pub after: PriorityInfo,
}
