use crate::elements::value_objects::element_id::ElementId;

/// Where a bulk priority change puts an element.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PriorityPlacement {
    pub element_id: ElementId,
    /// 1-based position among all elements; 1 is the very front of the queue.
    pub position: i64,
}
