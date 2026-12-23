use std::collections::HashMap;

use async_trait::async_trait;
use fractional_index::FractionalIndex;
use thiserror::Error;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::meta::Meta;
use crate::elements::value_objects::priority_change::PriorityChange;
use crate::elements::value_objects::priority_placement::PriorityPlacement;
use crate::elements::value_objects::priority_plan::PriorityPlan;
use crate::elements::value_objects::priority_target::PriorityTarget;
use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;

/// Where an element currently stands in the global priority queue.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PriorityInfo {
    /// 1-based position among all elements; 1 is the very front of the queue.
    pub position: i64,
    pub total: i64,
    /// Percentile: 0.00 (highest priority) .. 100.00 (lowest priority),
    /// computed as (position - 1) / (total - 1) * 100.
    pub percentile: f64,
}

impl PriorityInfo {
    pub fn at(position: i64, total: i64) -> Self {
        let percentile = if total <= 1 {
            0.0
        } else {
            // Multiply before dividing so whole-number percentiles stay exact for filter comparisons.
            ((position - 1) * 100) as f64 / (total - 1) as f64
        };
        PriorityInfo {
            position,
            total,
            percentile,
        }
    }

    /// The percentile gap between two adjacent positions.
    pub fn percentile_step(&self) -> f64 {
        if self.total <= 1 {
            1.0
        } else {
            100.0 / (self.total - 1) as f64
        }
    }
}

/// The live elements on either side of a slot in the priority queue.
#[derive(Debug, Clone, Default)]
pub struct PriorityNeighbors {
    /// Ranked just ahead of the slot, or `None` at the front of the queue.
    pub before: Option<Meta>,
    /// Ranked just behind the slot, or `None` at the back of the queue.
    pub after: Option<Meta>,
}

#[async_trait]
pub trait PriorityService: Send + Sync {
    /// Priority for a brand new element, placed by its study profile's
    /// inheritance policy relative to the element it was derived from.
    async fn get_priority_for_new_element(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
    ) -> Result<FractionalIndex, PriorityError>;

    /// Ascending priorities for `count` new elements derived from the same
    /// element, placed together where one would go. Costs what one does.
    async fn get_priorities_for_new_elements(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
        count: usize,
    ) -> Result<Vec<FractionalIndex>, PriorityError>;

    /// The 1-based position [`get_priority_for_new_element`] would place that
    /// element at, without creating it.
    async fn get_position_for_new_element(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
    ) -> Result<i64, PriorityError>;

    async fn get_priority_info(&self, id: ElementId) -> Result<PriorityInfo, PriorityError>;

    /// Priority info for a batch of elements, computed from a single pass over
    /// the full priority-ordered queue instead of one query per element.
    async fn get_priority_info_batch(
        &self,
        ids: &[ElementId],
    ) -> Result<HashMap<ElementId, PriorityInfo>, PriorityError>;

    /// Priorities for a batch restored from the trash (old priorities, ascending), as a block near their
    /// old spot, since the old values may have been reclaimed meanwhile.
    async fn get_priorities_for_restore(
        &self,
        old_priorities_ascending: &[FractionalIndex],
    ) -> Result<Vec<FractionalIndex>, PriorityError>;

    /// Moves the element to the given 1-based position among all elements
    /// (clamped to the valid range).
    async fn set_priority_by_position(
        &self,
        id: ElementId,
        position: i64,
    ) -> Result<(), PriorityError>;

    /// The elements `id` would sit between at the 1-based `position`, placed like [`set_priority_by_position`];
    /// `None` previews one not created yet, placed like [`get_priority_for_position`].
    async fn get_neighbors_at_position(
        &self,
        id: Option<ElementId>,
        position: i64,
    ) -> Result<PriorityNeighbors, PriorityError>;

    /// Where `target` is in the queue, clamped to it; `None` is an element not created yet, which the queue
    /// then counts too.
    async fn resolve_priority(
        &self,
        id: Option<ElementId>,
        target: PriorityTarget,
    ) -> Result<PriorityInfo, PriorityError>;

    /// Where `change` would put the elements, without moving them. Skips elements no longer live.
    async fn plan_priorities(
        &self,
        ids: &[ElementId],
        change: PriorityChange,
    ) -> Result<PriorityPlan, PriorityError>;

    /// Moves the elements to where [`plan_priorities`] puts them, and returns their old positions.
    async fn change_priorities(
        &self,
        ids: &[ElementId],
        change: PriorityChange,
    ) -> Result<Vec<PriorityPlacement>, PriorityError>;

    /// Moves every element to its position at once, the others keeping their order in the slots left, and
    /// returns their old positions: placing them back there undoes it. Skips elements no longer live.
    async fn set_priorities_by_position(
        &self,
        placements: &[PriorityPlacement],
    ) -> Result<Vec<PriorityPlacement>, PriorityError>;

    /// Priority for a new element at the 1-based `position`, clamped to 1..=queue size + 1 as it isn't
    /// counted yet.
    async fn get_priority_for_position(
        &self,
        position: i64,
    ) -> Result<FractionalIndex, PriorityError>;

    /// Current size of the priority queue (number of live elements).
    async fn get_queue_size(&self) -> Result<i64, PriorityError>;
}

#[derive(Debug, Error)]
pub enum PriorityError {
    #[error("No fractional index priority is available between the two adjacent elements")]
    PriorityExhausted,

    #[error("The range has fewer positions than the selected elements")]
    RangeTooNarrow,

    #[error(transparent)]
    Repository(#[from] RepositoryError),
}
