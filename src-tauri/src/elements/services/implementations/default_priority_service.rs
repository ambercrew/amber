use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use async_trait::async_trait;
use fractional_index::FractionalIndex;
use injector_derive::ScopeInjectable;

use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::priority_service::{
    PriorityError, PriorityInfo, PriorityNeighbors, PriorityService,
};
use crate::elements::utils::plan_priorities::{plan_priorities, position_at_percentile};
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::priority_change::PriorityChange;
use crate::elements::value_objects::priority_placement::PriorityPlacement;
use crate::elements::value_objects::priority_plan::PriorityPlan;
use crate::elements::value_objects::priority_target::PriorityTarget;
use crate::study::value_objects::priority_inheritance_policy::{
    Placement, PriorityInheritancePolicy,
};

#[derive(ScopeInjectable)]
pub struct DefaultPriorityService {
    meta_repository: Arc<dyn MetaRepository>,
}

#[async_trait]
impl PriorityService for DefaultPriorityService {
    async fn get_priority_for_new_element(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
    ) -> Result<FractionalIndex, PriorityError> {
        let mut priorities = self
            .get_priorities_for_new_elements(parent, policy, 1)
            .await?;
        Ok(priorities.pop().expect("one priority was asked for"))
    }

    async fn get_priorities_for_new_elements(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
        count: usize,
    ) -> Result<Vec<FractionalIndex>, PriorityError> {
        let total = self.meta_repository.count_all().await?;
        if count == 0 || total == 0 {
            return spread(None, None, count).ok_or(PriorityError::PriorityExhausted);
        }
        let position = self.new_element_position(parent, policy, total).await?;
        match self
            .try_get_priorities_for_position(position, count, total)
            .await
        {
            Err(PriorityError::PriorityExhausted) => {
                self.separate_equal_priorities().await?;
                self.try_get_priorities_for_position(position, count, total)
                    .await
            }
            other => other,
        }
    }

    async fn get_position_for_new_element(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
    ) -> Result<i64, PriorityError> {
        let total = self.meta_repository.count_all().await?;
        if total == 0 {
            return Ok(1);
        }
        self.new_element_position(parent, policy, total).await
    }

    async fn get_priority_info(&self, id: ElementId) -> Result<PriorityInfo, PriorityError> {
        let total = self.meta_repository.count_all().await?;
        let ranked_ahead = self.meta_repository.count_with_lower_priority(id).await?;
        Ok(PriorityInfo::at(ranked_ahead + 1, total))
    }

    async fn get_priority_info_batch(
        &self,
        ids: &[ElementId],
    ) -> Result<HashMap<ElementId, PriorityInfo>, PriorityError> {
        if ids.is_empty() {
            return Ok(HashMap::new());
        }
        let ordered = self.meta_repository.get_ids_ordered_by_priority().await?;
        let total = ordered.len() as i64;
        let wanted: HashSet<ElementId> = ids.iter().copied().collect();

        let mut result = HashMap::with_capacity(wanted.len());
        for (index, element_id) in ordered.into_iter().enumerate() {
            if !wanted.contains(&element_id) {
                continue;
            }
            result.insert(element_id, PriorityInfo::at(index as i64 + 1, total));
        }
        Ok(result)
    }

    async fn set_priority_by_position(
        &self,
        id: ElementId,
        position: i64,
    ) -> Result<(), PriorityError> {
        match self.try_set_priority_by_position(id, position).await {
            Err(PriorityError::PriorityExhausted) => {
                self.separate_equal_priorities().await?;
                self.try_set_priority_by_position(id, position).await
            }
            other => other,
        }
    }

    async fn get_priorities_for_restore(
        &self,
        old_priorities_ascending: &[FractionalIndex],
    ) -> Result<Vec<FractionalIndex>, PriorityError> {
        if old_priorities_ascending.is_empty() {
            return Ok(Vec::new());
        }
        match self
            .try_get_priorities_for_restore(old_priorities_ascending)
            .await
        {
            Err(PriorityError::PriorityExhausted) => {
                self.separate_equal_priorities().await?;
                self.try_get_priorities_for_restore(old_priorities_ascending)
                    .await
            }
            other => other,
        }
    }

    async fn get_neighbors_at_position(
        &self,
        id: Option<ElementId>,
        position: i64,
    ) -> Result<PriorityNeighbors, PriorityError> {
        let total = self.meta_repository.count_all().await?;
        if total == 0 {
            return Ok(PriorityNeighbors::default());
        }
        let clamped_position = match id {
            Some(_) => position.clamp(1, total),
            None => clamp_new_element_position(position, total),
        };
        self.neighbors_at(id, clamped_position - 1).await
    }

    async fn resolve_priority(
        &self,
        id: Option<ElementId>,
        target: PriorityTarget,
    ) -> Result<PriorityInfo, PriorityError> {
        let live = self.meta_repository.count_all().await?;
        let total = if id.is_some() { live.max(1) } else { live + 1 };
        let position = match target {
            PriorityTarget::Position { position } => position.clamp(1, total),
            PriorityTarget::Percentile { percentile } => position_at_percentile(percentile, total),
        };
        Ok(PriorityInfo::at(position, total))
    }

    async fn plan_priorities(
        &self,
        ids: &[ElementId],
        change: PriorityChange,
    ) -> Result<PriorityPlan, PriorityError> {
        let queue = self.meta_repository.get_ids_ordered_by_priority().await?;
        Ok(plan_priorities(&queue, ids, change))
    }

    async fn change_priorities(
        &self,
        ids: &[ElementId],
        change: PriorityChange,
    ) -> Result<Vec<PriorityPlacement>, PriorityError> {
        let PriorityPlan::Fits(planned) = self.plan_priorities(ids, change).await? else {
            return Err(PriorityError::RangeTooNarrow);
        };
        let placements: Vec<_> = planned
            .iter()
            .map(|item| PriorityPlacement {
                element_id: item.element_id,
                position: item.after.position,
            })
            .collect();
        self.set_priorities_by_position(&placements).await
    }

    async fn set_priorities_by_position(
        &self,
        placements: &[PriorityPlacement],
    ) -> Result<Vec<PriorityPlacement>, PriorityError> {
        match self.try_set_priorities_by_position(placements).await {
            Err(PriorityError::PriorityExhausted) => {
                self.separate_equal_priorities().await?;
                self.try_set_priorities_by_position(placements).await
            }
            other => other,
        }
    }

    async fn get_priority_for_position(
        &self,
        position: i64,
    ) -> Result<FractionalIndex, PriorityError> {
        match self.try_get_priority_for_position(position).await {
            Err(PriorityError::PriorityExhausted) => {
                self.separate_equal_priorities().await?;
                self.try_get_priority_for_position(position).await
            }
            other => other,
        }
    }

    async fn get_queue_size(&self) -> Result<i64, PriorityError> {
        Ok(self.meta_repository.count_all().await?)
    }
}

impl DefaultPriorityService {
    /// The elements on either side of the zero-based queue `index`, skipping
    /// `excluding` (the element being moved, if it already exists).
    async fn neighbors_at(
        &self,
        excluding: Option<ElementId>,
        index: i64,
    ) -> Result<PriorityNeighbors, PriorityError> {
        let before = if index > 0 {
            self.meta_repository
                .get_at_priority_offset(excluding, index - 1)
                .await?
        } else {
            None
        };
        let after = self
            .meta_repository
            .get_at_priority_offset(excluding, index)
            .await?;
        Ok(PriorityNeighbors { before, after })
    }

    /// The 1-based slot a new element takes under `policy`: placed relative to `parent`, held back by
    /// the policy's ceiling and clamped to the queue.
    async fn new_element_position(
        &self,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
        total: i64,
    ) -> Result<i64, PriorityError> {
        let position = self
            .target_position(parent, policy.placement, total)
            .await?;
        let position = self.apply_ceiling(position, parent, policy, total);
        Ok(clamp_new_element_position(position, total))
    }

    /// Holds `position` back to the ceiling, so a parent near the front doesn't drag its descendants there;
    /// with no parent there's nothing to cap, and the element keeps the mid-queue default.
    fn apply_ceiling(
        &self,
        position: i64,
        parent: Option<ElementId>,
        policy: PriorityInheritancePolicy,
        total: i64,
    ) -> i64 {
        let absolute = matches!(policy.placement, Placement::FixedPercentile { .. });
        match policy.ceiling_percentile {
            Some(ceiling) if parent.is_some() || absolute => {
                position.max(position_for_percentile(ceiling, total))
            }
            _ => position,
        }
    }

    async fn target_position(
        &self,
        parent: Option<ElementId>,
        placement: Placement,
        total: i64,
    ) -> Result<i64, PriorityError> {
        let parent = match (placement, parent) {
            (Placement::FixedPercentile { percentile }, _) => {
                return Ok(position_for_percentile(percentile, total));
            }
            (_, None) => return Ok(position_for_percentile(NO_PARENT_PERCENTILE, total)),
            (_, Some(parent)) => parent,
        };
        let position = self
            .meta_repository
            .count_with_lower_priority(parent)
            .await?
            + 1;

        Ok(match placement {
            Placement::AboveParent => position,
            Placement::BelowParent => position + 1,
            Placement::OffsetFromParent { offset_percentile } => {
                position + offset_positions(offset_percentile, total)
            }
            Placement::FixedPercentile { .. } => unreachable!("returned above"),
        })
    }

    async fn try_set_priority_by_position(
        &self,
        id: ElementId,
        position: i64,
    ) -> Result<(), PriorityError> {
        let total = self.meta_repository.count_all().await?;
        if total == 0 {
            return Ok(());
        }
        let PriorityNeighbors { before, after } = self
            .neighbors_at(Some(id), position.clamp(1, total) - 1)
            .await?;

        let new_priority = match (&before, &after) {
            (Some(before), Some(after)) => {
                FractionalIndex::new_between(&before.priority, &after.priority)
                    .ok_or(PriorityError::PriorityExhausted)?
            }
            (Some(before), None) => FractionalIndex::new_after(&before.priority),
            (None, Some(after)) => FractionalIndex::new_before(&after.priority),
            (None, None) => FractionalIndex::default(),
        };

        self.meta_repository.set_priority(id, new_priority).await?;
        Ok(())
    }

    /// Gives each run of moved neighbors priorities between the unmoved elements around it. Nothing is
    /// written when a run has no room.
    async fn try_set_priorities_by_position(
        &self,
        placements: &[PriorityPlacement],
    ) -> Result<Vec<PriorityPlacement>, PriorityError> {
        let current = self.meta_repository.get_ids_ordered_by_priority().await?;
        let target = placed_order(&current, placements);
        let moved: HashSet<ElementId> = placements.iter().map(|p| p.element_id).collect();
        let previous = (1..)
            .zip(&current)
            .filter(|(_, id)| moved.contains(id))
            .map(|(position, id)| PriorityPlacement {
                element_id: *id,
                position,
            })
            .collect();
        if target == current {
            return Ok(previous);
        }
        let priorities: HashMap<ElementId, FractionalIndex> =
            self.ordered_priorities().await?.into_iter().collect();

        let mut changes = Vec::with_capacity(moved.len());
        let mut lower = None;
        let mut end = 0;
        for run in target.chunk_by(|a, b| moved.contains(a) == moved.contains(b)) {
            end += run.len();
            if !moved.contains(&run[0]) {
                lower = run.last().map(|id| &priorities[id]);
                continue;
            }
            let upper = target.get(end).map(|id| &priorities[id]);
            changes.extend(
                changed_priorities(run, &priorities, lower, upper)
                    .ok_or(PriorityError::PriorityExhausted)?,
            );
        }
        for (id, priority) in changes {
            self.meta_repository.set_priority(id, priority).await?;
        }
        Ok(previous)
    }

    /// `try_set_priority_by_position`'s placement for an element not created yet, returned, not saved.
    /// Equal neighbors (a sync duplicate) leave no midpoint: report `PriorityExhausted` so callers separate them.
    async fn try_get_priority_for_position(
        &self,
        position: i64,
    ) -> Result<FractionalIndex, PriorityError> {
        let total = self.meta_repository.count_all().await?;
        let mut priorities = self
            .try_get_priorities_for_position(position, 1, total)
            .await?;
        Ok(priorities.pop().expect("one priority was asked for"))
    }

    /// `count` ascending priorities for new elements at `position`, between its neighbors; `total` is
    /// the element count, which separating equal priorities leaves unchanged.
    async fn try_get_priorities_for_position(
        &self,
        position: i64,
        count: usize,
        total: i64,
    ) -> Result<Vec<FractionalIndex>, PriorityError> {
        if total == 0 {
            return spread(None, None, count).ok_or(PriorityError::PriorityExhausted);
        }
        let PriorityNeighbors { before, after } = self
            .neighbors_at(None, clamp_new_element_position(position, total) - 1)
            .await?;
        let lower = before.as_ref().map(|meta| &meta.priority);
        let upper = after.as_ref().map(|meta| &meta.priority);
        spread(lower, upper, count).ok_or(PriorityError::PriorityExhausted)
    }

    /// Splits the gap between the live neighbors of the batch's old range.
    async fn try_get_priorities_for_restore(
        &self,
        old_priorities_ascending: &[FractionalIndex],
    ) -> Result<Vec<FractionalIndex>, PriorityError> {
        let lowest = old_priorities_ascending
            .first()
            .expect("caller checked non-empty");
        let highest = old_priorities_ascending
            .last()
            .expect("caller checked non-empty");

        let upper_bound = self.meta_repository.get_priority_after(highest).await?;
        let mut lower_bound = self.meta_repository.get_priority_before(lowest).await?;

        let mut result = Vec::with_capacity(old_priorities_ascending.len());
        for _ in old_priorities_ascending {
            let priority = self
                .next_free_priority(lower_bound.as_ref(), upper_bound.as_ref())
                .await?;
            lower_bound = Some(priority.clone());
            result.push(priority);
        }
        Ok(result)
    }

    /// Splitting the same bounds always gives the same bytes, so a value between them may belong to an
    /// element inserted there since; narrow from the bottom until an unclaimed one turns up.
    async fn next_free_priority(
        &self,
        lower_bound: Option<&FractionalIndex>,
        upper_bound: Option<&FractionalIndex>,
    ) -> Result<FractionalIndex, PriorityError> {
        let mut lower_bound = lower_bound.cloned();
        loop {
            let candidate = match (&lower_bound, upper_bound) {
                (Some(lower), Some(upper)) => FractionalIndex::new_between(lower, upper)
                    .ok_or(PriorityError::PriorityExhausted)?,
                (Some(lower), None) => FractionalIndex::new_after(lower),
                (None, Some(upper)) => FractionalIndex::new_before(upper),
                (None, None) => FractionalIndex::default(),
            };
            if !self.meta_repository.priority_is_taken(&candidate).await? {
                return Ok(candidate);
            }
            lower_bound = Some(candidate);
        }
    }

    /// Every live element with its priority, in queue order.
    async fn ordered_priorities(&self) -> Result<Vec<(ElementId, FractionalIndex)>, PriorityError> {
        let ids = self.meta_repository.get_ids_ordered_by_priority().await?;
        let priorities = self.meta_repository.get_priorities_ordered().await?;
        Ok(ids
            .into_iter()
            .zip(priorities)
            .map(|(id, bytes)| {
                let priority =
                    FractionalIndex::from_bytes(bytes).expect("Invalid fractional index");
                (id, priority)
            })
            .collect())
    }

    /// Makes room between elements sharing a priority, the only ones without any. The others aren't
    /// written, as each write marks its element as modified and syncs it.
    async fn separate_equal_priorities(&self) -> Result<(), PriorityError> {
        let ordered = self.ordered_priorities().await?;
        let mut end = 0;
        for equal in ordered.chunk_by(|(_, a), (_, b)| a == b) {
            end += equal.len();
            let (_, shared) = &equal[0];
            let next = ordered.get(end).map(|(_, priority)| priority);
            let priorities = spread(Some(shared), next, equal.len() - 1)
                .ok_or(PriorityError::PriorityExhausted)?;
            for ((id, _), priority) in equal[1..].iter().zip(priorities) {
                self.meta_repository.set_priority(*id, priority).await?;
            }
        }
        Ok(())
    }
}

/// `current` with every placed element at its position, clamped to the queue and, where positions
/// collide, on the nearest free slot that keeps their order.
fn placed_order(current: &[ElementId], placements: &[PriorityPlacement]) -> Vec<ElementId> {
    let live: HashSet<ElementId> = current.iter().copied().collect();
    let positions: HashMap<ElementId, i64> = placements
        .iter()
        .filter(|placement| live.contains(&placement.element_id))
        .map(|placement| (placement.element_id, placement.position))
        .collect();
    // In queue order first, so elements asking for the same position keep theirs.
    let mut placed: Vec<(ElementId, i64)> = current
        .iter()
        .filter_map(|id| positions.get(id).map(|position| (*id, *position)))
        .collect();
    placed.sort_by_key(|(_, position)| *position);

    let mut others = current.iter().filter(|id| !positions.contains_key(id));
    let mut order = Vec::with_capacity(current.len());
    for (index, (id, position)) in placed.iter().enumerate() {
        let still_to_place = placed.len() - index;
        let slot = (*position).clamp(1, (current.len() - still_to_place + 1) as i64) as usize;
        let gap = (slot - 1).saturating_sub(order.len());
        order.extend(others.by_ref().take(gap));
        order.push(*id);
    }
    order.extend(others);
    order
}

/// New priorities that put `run` in its order between the bounds, only for the elements that need one;
/// `None` when the bounds leave no room.
fn changed_priorities(
    run: &[ElementId],
    priorities: &HashMap<ElementId, FractionalIndex>,
    lower: Option<&FractionalIndex>,
    upper: Option<&FractionalIndex>,
) -> Option<Vec<(ElementId, FractionalIndex)>> {
    let current: Vec<_> = run.iter().map(|id| &priorities[id]).collect();
    let mut changes = Vec::new();
    let mut lower = lower;
    let mut start = 0;
    for kept in longest_ascending(&current, lower, upper) {
        let keys = spread(lower, Some(current[kept]), kept - start)?;
        changes.extend(run[start..kept].iter().copied().zip(keys));
        lower = Some(current[kept]);
        start = kept + 1;
    }
    let keys = spread(lower, upper, run.len() - start)?;
    changes.extend(run[start..].iter().copied().zip(keys));
    Some(changes)
}

/// The indexes of the most `priorities` that already ascend strictly between the bounds.
fn longest_ascending(
    priorities: &[&FractionalIndex],
    lower: Option<&FractionalIndex>,
    upper: Option<&FractionalIndex>,
) -> Vec<usize> {
    // Where the best sequence of each length ends, and what comes before each index in its own.
    let mut ends: Vec<usize> = Vec::new();
    let mut previous = vec![None; priorities.len()];
    for (index, priority) in priorities.iter().copied().enumerate() {
        let within_bounds = lower.is_none_or(|lower| lower < priority)
            && upper.is_none_or(|upper| priority < upper);
        if !within_bounds {
            continue;
        }
        let length = ends.partition_point(|&end| priorities[end] < priority);
        previous[index] = length.checked_sub(1).map(|shorter| ends[shorter]);
        match ends.get_mut(length) {
            Some(end) => *end = index,
            None => ends.push(index),
        }
    }
    let mut kept: Vec<usize> =
        std::iter::successors(ends.last().copied(), |&index| previous[index]).collect();
    kept.reverse();
    kept
}

/// `count` ascending keys strictly between the bounds, bisecting the gap so
/// they stay short; `None` when the bounds leave no room.
fn spread(
    lower: Option<&FractionalIndex>,
    upper: Option<&FractionalIndex>,
    count: usize,
) -> Option<Vec<FractionalIndex>> {
    let mut keys = Vec::with_capacity(count);
    spread_into(lower, upper, count, &mut keys)?;
    Some(keys)
}

fn spread_into(
    lower: Option<&FractionalIndex>,
    upper: Option<&FractionalIndex>,
    count: usize,
    keys: &mut Vec<FractionalIndex>,
) -> Option<()> {
    if count == 0 {
        return Some(());
    }
    let middle = match (lower, upper) {
        (Some(lower), Some(upper)) => FractionalIndex::new_between(lower, upper)?,
        (Some(lower), None) => FractionalIndex::new_after(lower),
        (None, Some(upper)) => FractionalIndex::new_before(upper),
        (None, None) => FractionalIndex::default(),
    };
    let below = (count - 1) / 2;
    spread_into(lower, Some(&middle), below, keys)?;
    keys.push(middle.clone());
    spread_into(Some(&middle), upper, count - 1 - below, keys)
}

/// The new element isn't counted in `total` yet, so it can take any position
/// from 1 (the front) up to `total + 1` (the very back).
fn clamp_new_element_position(position: i64, total: i64) -> i64 {
    position.clamp(1, total + 1)
}

/// Where a parent-relative placement lands when there is no parent: the middle
/// of the queue, so an untriaged element neither jumps the line nor sinks.
const NO_PARENT_PERCENTILE: f64 = 50.0;

/// The 1-based slot an element not created yet takes to report `percentile`; see
/// [`DefaultPriorityService::get_priority_for_percentile`] for why the span is `total`, not `total - 1`.
fn position_for_percentile(percentile: f64, total: i64) -> i64 {
    let clamped = percentile.clamp(0.0, 100.0);
    (clamped * total as f64 / 100.0).round() as i64 + 1
}

/// `offset_percentile` as a number of positions, measured against the same
/// span [`PriorityInfo::at`] uses, so an offset of 0 covers no distance at all.
fn offset_positions(offset_percentile: f64, total: i64) -> i64 {
    let span = (total - 1).max(0) as f64;
    (offset_percentile * span / 100.0).round() as i64
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use chrono::Utc;
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use crate::{
        elements::{
            entities::folder::Folder,
            repositories::{folder_repository::FolderRepository, meta_repository::MetaRepository},
            value_objects::{element_id::ElementId, meta::Meta},
        },
        infrastructure::{
            repositories::sqlite::{
                sqlite_folder_repository::SqliteFolderRepository,
                sqlite_meta_repository::SqliteMetaRepository,
            },
            value_objects::db_transaction::DbTransaction,
        },
        test_utils::create_test_injector,
    };

    use super::*;
    use crate::elements::value_objects::priority_change::PriorityOrder;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        injector
    }

    fn policy(placement: Placement) -> PriorityInheritancePolicy {
        PriorityInheritancePolicy {
            placement,
            ceiling_percentile: None,
        }
    }

    fn capped(placement: Placement, ceiling_percentile: f64) -> PriorityInheritancePolicy {
        PriorityInheritancePolicy {
            placement,
            ceiling_percentile: Some(ceiling_percentile),
        }
    }

    fn make_folder(priority: FractionalIndex) -> Folder {
        Folder {
            meta: Meta {
                element_id: ElementId::Folder(Uuid::new_v4()),
                name: "test".into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent: None,
                position: FractionalIndex::default(),
                priority,
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
        }
    }

    /// Builds a queue of `count` folders with ascending priorities and returns
    /// their ids in priority order (front of the queue first).
    async fn make_queue(
        folder_repo: &Arc<dyn FolderRepository>,
        count: usize,
    ) -> Vec<(ElementId, FractionalIndex)> {
        let mut priority = FractionalIndex::default();
        let mut created = Vec::with_capacity(count);
        for _ in 0..count {
            let folder = make_folder(priority.clone());
            created.push((folder.meta.element_id, priority.clone()));
            priority = FractionalIndex::new_after(&priority);
            folder_repo.create(folder).await.unwrap();
        }
        created
    }

    #[tokio::test]
    async fn get_position_for_new_element_returns_the_slot_the_priority_is_allocated_in() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let parent_id = queue[4].0;
        let policy = capped(Placement::BelowParent, 20.0);

        // Act

        let position = service
            .get_position_for_new_element(Some(parent_id), policy)
            .await
            .unwrap();
        let actual = service
            .get_priority_for_new_element(Some(parent_id), policy)
            .await
            .unwrap();

        // Assert

        let expected = service.get_priority_for_position(position).await.unwrap();
        assert_eq!(expected, actual);
    }

    #[tokio::test]
    async fn get_position_for_new_element_on_empty_queue_returns_the_front() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;

        // Act

        let actual = service
            .get_position_for_new_element(None, policy(Placement::AboveParent))
            .await
            .unwrap();

        // Assert

        assert_eq!(1, actual);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_capped_without_parent_returns_middle_of_queue() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;

        // Act

        let actual = service
            .get_priority_for_new_element(None, capped(Placement::AboveParent, 20.0))
            .await
            .unwrap();

        // Assert

        assert!(queue[4].1 < actual && actual < queue[5].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_below_parent_returns_between_parent_and_next() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 3).await;
        let (parent_id, parent_priority) = queue[0].clone();
        let next_priority = queue[1].1.clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), policy(Placement::BelowParent))
            .await
            .unwrap();

        // Assert

        assert!(parent_priority < actual);
        assert!(actual < next_priority);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_below_parent_at_back_returns_after_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 2).await;
        let (parent_id, parent_priority) = queue[1].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), policy(Placement::BelowParent))
            .await
            .unwrap();

        // Assert

        assert!(parent_priority < actual);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_offset_from_parent_returns_behind_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, parent_priority) = queue[0].clone();

        // Act

        // Parent sits at 0%, so +50 lands it halfway down a ten-element queue.
        let actual = service
            .get_priority_for_new_element(
                Some(parent_id),
                policy(Placement::OffsetFromParent {
                    offset_percentile: 50.0,
                }),
            )
            .await
            .unwrap();

        // Assert

        assert!(parent_priority < actual);
        assert!(actual > queue[4].1);
        assert!(actual < queue[5].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_offset_from_parent_zero_offset_returns_parent_slot() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, parent_priority) = queue[5].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(
                Some(parent_id),
                policy(Placement::OffsetFromParent {
                    offset_percentile: 0.0,
                }),
            )
            .await
            .unwrap();

        // Assert

        assert!(queue[4].1 < actual);
        assert!(actual < parent_priority);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_capped_parent_ahead_of_ceiling_returns_at_ceiling() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, parent_priority) = queue[0].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), capped(Placement::AboveParent, 20.0))
            .await
            .unwrap();

        // Assert

        assert!(parent_priority < actual);
        assert!(actual > queue[1].1);
        assert!(actual < queue[2].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_capped_parent_behind_ceiling_returns_above_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, parent_priority) = queue[8].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), capped(Placement::AboveParent, 20.0))
            .await
            .unwrap();

        // Assert

        assert!(queue[7].1 < actual);
        assert!(actual < parent_priority);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_capped_below_parent_holds_at_ceiling() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, parent_priority) = queue[0].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), capped(Placement::BelowParent, 30.0))
            .await
            .unwrap();

        // Assert — just behind the parent would be 1, so the ceiling wins.

        assert!(parent_priority < actual);
        assert!(queue[2].1 < actual);
        assert!(actual < queue[3].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_capped_below_parent_behind_ceiling_keeps_placement() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, parent_priority) = queue[7].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), capped(Placement::BelowParent, 30.0))
            .await
            .unwrap();

        // Assert — the parent already sits behind the ceiling, so the cap
        // never applies and the element lands right behind it.

        assert!(parent_priority < actual);
        assert!(actual < queue[8].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_capped_offset_holds_at_ceiling() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;
        let (parent_id, _) = queue[5].clone();

        // Act — a -50 offset would reach the front of the queue.

        let actual = service
            .get_priority_for_new_element(
                Some(parent_id),
                capped(
                    Placement::OffsetFromParent {
                        offset_percentile: -50.0,
                    },
                    40.0,
                ),
            )
            .await
            .unwrap();

        // Assert

        assert!(queue[3].1 < actual);
        assert!(actual < queue[4].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_fixed_percentile_without_parent_returns_at_percentile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 10).await;

        // Act

        let actual = service
            .get_priority_for_new_element(
                None,
                policy(Placement::FixedPercentile { percentile: 50.0 }),
            )
            .await
            .unwrap();

        // Assert

        assert!(queue[4].1 < actual);
        assert!(actual < queue[5].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_parent_relative_policy_without_parent_returns_middle() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 3).await;

        // Act

        let actual = service
            .get_priority_for_new_element(None, policy(Placement::BelowParent))
            .await
            .unwrap();

        // Assert

        assert!(queue[1].1 < actual && actual < queue[2].1);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_above_parent_returns_ahead_of_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 3).await;
        let (parent_id, parent_priority) = queue[1].clone();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), policy(Placement::AboveParent))
            .await
            .unwrap();

        // Assert

        assert!(queue[0].1 < actual);
        assert!(actual < parent_priority);
    }

    #[tokio::test]
    async fn get_priority_for_position_front_on_empty_queue_returns_default() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;

        // Act

        let actual = service.get_priority_for_position(1).await.unwrap();

        // Assert

        assert_eq!(FractionalIndex::default(), actual);
    }

    #[tokio::test]
    async fn get_priority_for_position_front_with_existing_returns_before_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let existing = make_folder(FractionalIndex::default());
        folder_repo.create(existing).await.unwrap();

        // Act

        let actual = service.get_priority_for_position(1).await.unwrap();

        // Assert

        assert!(actual < FractionalIndex::default());
    }

    #[tokio::test]
    async fn get_priority_for_new_element_above_parent_with_no_previous_returns_before_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let parent = make_folder(FractionalIndex::default());
        let parent_id = parent.meta.element_id;
        folder_repo.create(parent).await.unwrap();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), policy(Placement::AboveParent))
            .await
            .unwrap();

        // Assert

        assert!(actual < FractionalIndex::default());
    }

    #[tokio::test]
    async fn get_priority_for_new_element_above_parent_with_previous_returns_between_previous_and_parent()
     {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let previous_priority = FractionalIndex::default();
        let parent_priority = FractionalIndex::new_after(&previous_priority);
        let previous = make_folder(previous_priority.clone());
        let parent = make_folder(parent_priority.clone());
        let parent_id = parent.meta.element_id;
        folder_repo.create(previous).await.unwrap();
        folder_repo.create(parent).await.unwrap();

        // Act

        let actual = service
            .get_priority_for_new_element(Some(parent_id), policy(Placement::AboveParent))
            .await
            .unwrap();

        // Assert

        assert!(actual > previous_priority);
        assert!(actual < parent_priority);
    }

    #[tokio::test]
    async fn get_priority_info_single_element_is_position_one_zero_percentile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let folder = make_folder(FractionalIndex::default());
        let id = folder.meta.element_id;
        folder_repo.create(folder).await.unwrap();

        // Act

        let info = service.get_priority_info(id).await.unwrap();

        // Assert

        assert_eq!(1, info.position);
        assert_eq!(1, info.total);
        assert_eq!(0.0, info.percentile);
    }

    #[test]
    fn priority_info_whole_number_percentile_is_exact() {
        // Arrange

        let position = 30;
        let total = 101;

        // Act

        let info = PriorityInfo::at(position, total);

        // Assert

        assert_eq!(29.0, info.percentile);
    }

    #[tokio::test]
    async fn get_priority_info_last_of_three_is_hundred_percentile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let pos_c = FractionalIndex::new_after(&pos_b);
        let a = make_folder(pos_a);
        let b = make_folder(pos_b);
        let c = make_folder(pos_c);
        let c_id = c.meta.element_id;
        folder_repo.create(a).await.unwrap();
        folder_repo.create(b).await.unwrap();
        folder_repo.create(c).await.unwrap();

        // Act

        let info = service.get_priority_info(c_id).await.unwrap();

        // Assert

        assert_eq!(3, info.position);
        assert_eq!(3, info.total);
        assert_eq!(100.0, info.percentile);
    }

    #[tokio::test]
    async fn get_priority_info_batch_multiple_ids_matches_individual_lookups() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let pos_c = FractionalIndex::new_after(&pos_b);
        let a = make_folder(pos_a);
        let b = make_folder(pos_b);
        let c = make_folder(pos_c);
        let a_id = a.meta.element_id;
        let c_id = c.meta.element_id;
        folder_repo.create(a).await.unwrap();
        folder_repo.create(b).await.unwrap();
        folder_repo.create(c).await.unwrap();

        // Act

        let batch = service
            .get_priority_info_batch(&[a_id, c_id])
            .await
            .unwrap();

        // Assert

        assert_eq!(2, batch.len());
        assert_eq!(service.get_priority_info(a_id).await.unwrap(), batch[&a_id]);
        assert_eq!(service.get_priority_info(c_id).await.unwrap(), batch[&c_id]);
    }

    #[tokio::test]
    async fn get_priority_info_batch_empty_ids_returns_empty_map() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        folder_repo
            .create(make_folder(FractionalIndex::default()))
            .await
            .unwrap();

        // Act

        let batch = service.get_priority_info_batch(&[]).await.unwrap();

        // Assert

        assert!(batch.is_empty());
    }

    #[tokio::test]
    async fn set_priority_by_position_moves_element_to_front() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let a = make_folder(pos_a);
        let b = make_folder(pos_b);
        let a_id = a.meta.element_id;
        let b_id = b.meta.element_id;
        folder_repo.create(a).await.unwrap();
        folder_repo.create(b).await.unwrap();

        // Act — move B (currently position 2) to position 1

        service.set_priority_by_position(b_id, 1).await.unwrap();

        // Assert

        let a_meta = meta_repo.get_by_id(a_id.id()).await.unwrap();
        let b_meta = meta_repo.get_by_id(b_id.id()).await.unwrap();
        assert!(b_meta.priority < a_meta.priority);
    }

    #[tokio::test]
    async fn get_neighbors_at_position_middle_returns_elements_on_either_side() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — move the last element to position 2

        let actual = service
            .get_neighbors_at_position(Some(ids[3]), 2)
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(ids[0]), actual.before.map(|meta| meta.element_id));
        assert_eq!(Some(ids[1]), actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn get_neighbors_at_position_current_position_skips_the_element_itself() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — keep the third element at its own position 3

        let actual = service
            .get_neighbors_at_position(Some(ids[2]), 3)
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(ids[1]), actual.before.map(|meta| meta.element_id));
        assert_eq!(Some(ids[3]), actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn get_neighbors_at_position_front_returns_no_element_before() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — move the last element to the front

        let actual = service
            .get_neighbors_at_position(Some(ids[3]), 1)
            .await
            .unwrap();

        // Assert

        assert_eq!(None, actual.before.map(|meta| meta.element_id));
        assert_eq!(Some(ids[0]), actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn get_neighbors_at_position_back_returns_no_element_after() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — move the first element to the back

        let actual = service
            .get_neighbors_at_position(Some(ids[0]), 4)
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(ids[3]), actual.before.map(|meta| meta.element_id));
        assert_eq!(None, actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn get_neighbors_at_position_out_of_range_clamps_to_back() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — ask for a position past the end

        let actual = service
            .get_neighbors_at_position(Some(ids[0]), 99)
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(ids[3]), actual.before.map(|meta| meta.element_id));
        assert_eq!(None, actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn get_neighbors_at_position_new_element_returns_elements_on_either_side() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — preview a new element at position 2

        let actual = service.get_neighbors_at_position(None, 2).await.unwrap();

        // Assert

        assert_eq!(Some(ids[0]), actual.before.map(|meta| meta.element_id));
        assert_eq!(Some(ids[1]), actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn get_neighbors_at_position_new_element_past_the_end_returns_the_last_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let ids: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();

        // Act — preview a new element after every existing one

        let actual = service.get_neighbors_at_position(None, 5).await.unwrap();

        // Assert

        assert_eq!(Some(ids[3]), actual.before.map(|meta| meta.element_id));
        assert_eq!(None, actual.after.map(|meta| meta.element_id));
    }

    #[tokio::test]
    async fn resolve_priority_converts_and_clamps_and_counts_a_new_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let existing = Some(make_queue(&folder_repo, 5).await[0].0);
        let position = |position| PriorityTarget::Position { position };
        let percentile = |percentile| PriorityTarget::Percentile { percentile };

        for (id, target, expected) in [
            (existing, position(3), (3, 5, 50.0)),
            (existing, position(99), (5, 5, 100.0)),
            (existing, position(0), (1, 5, 0.0)),
            (existing, percentile(60.0), (3, 5, 50.0)),
            (existing, percentile(120.0), (5, 5, 100.0)),
            (None, position(6), (6, 6, 100.0)),
            (None, percentile(20.0), (2, 6, 20.0)),
        ] {
            // Act

            let actual = service.resolve_priority(id, target).await.unwrap();

            // Assert

            assert_eq!(
                expected,
                (actual.position, actual.total, actual.percentile),
                "{id:?} at {target:?}"
            );
        }
    }

    #[tokio::test]
    async fn get_priority_for_position_empty_queue_returns_default() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;

        // Act

        let actual = service.get_priority_for_position(1).await.unwrap();

        // Assert

        assert_eq!(FractionalIndex::default(), actual);
    }

    #[tokio::test]
    async fn get_priority_for_position_middle_position_lands_between_the_middle_two() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let pos_c = FractionalIndex::new_after(&pos_b);
        let pos_d = FractionalIndex::new_after(&pos_c);
        folder_repo
            .create(make_folder(pos_a.clone()))
            .await
            .unwrap();
        folder_repo
            .create(make_folder(pos_b.clone()))
            .await
            .unwrap();
        folder_repo
            .create(make_folder(pos_c.clone()))
            .await
            .unwrap();
        folder_repo
            .create(make_folder(pos_d.clone()))
            .await
            .unwrap();

        // Act — position 3 of the resulting 5 lands between the 2nd and 3rd
        // existing elements.

        let actual = service.get_priority_for_position(3).await.unwrap();

        // Assert

        assert!(actual > pos_b);
        assert!(actual < pos_c);
    }

    #[tokio::test]
    async fn get_priority_for_position_beyond_the_end_clamps_to_the_back() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        folder_repo.create(make_folder(pos_a)).await.unwrap();
        folder_repo
            .create(make_folder(pos_b.clone()))
            .await
            .unwrap();

        // Act — only 2 elements exist, so position 100 clamps to position 3 (the back).

        let actual = service.get_priority_for_position(100).await.unwrap();

        // Assert

        assert!(actual > pos_b);
    }

    #[tokio::test]
    async fn get_priority_for_position_does_not_move_existing_elements() {
        // Arrange — inserting a new element must never move anyone else's priority, unlike
        // set_priority_by_position, which relocates the moved element.

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let a = make_folder(pos_a.clone());
        let b = make_folder(pos_b.clone());
        let a_id = a.meta.element_id;
        let b_id = b.meta.element_id;
        folder_repo.create(a).await.unwrap();
        folder_repo.create(b).await.unwrap();

        // Act

        service.get_priority_for_position(2).await.unwrap();

        // Assert

        assert_eq!(
            pos_a,
            meta_repo.get_by_id(a_id.id()).await.unwrap().priority
        );
        assert_eq!(
            pos_b,
            meta_repo.get_by_id(b_id.id()).await.unwrap().priority
        );
    }

    #[tokio::test]
    async fn get_queue_size_matches_count_all() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        folder_repo
            .create(make_folder(FractionalIndex::default()))
            .await
            .unwrap();

        // Act

        let actual = service.get_queue_size().await.unwrap();

        // Assert

        assert_eq!(1, actual);
    }

    #[tokio::test]
    async fn get_priority_for_new_element_above_parent_adjacent_keys_returns_between_them() {
        // Arrange — three folders, the first two with adjacent keys set through SQL.

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let tx = scope.resolve::<DbTransaction>().await;

        let previous = make_folder(FractionalIndex::default());
        let parent = make_folder(FractionalIndex::new_after(&FractionalIndex::default()));
        let other = make_folder(FractionalIndex::new_after(&FractionalIndex::new_after(
            &FractionalIndex::default(),
        )));
        let previous_id = previous.meta.element_id.id();
        let parent_id = parent.meta.element_id;
        let other_id = other.meta.element_id;
        folder_repo.create(previous).await.unwrap();
        folder_repo.create(parent).await.unwrap();
        folder_repo.create(other).await.unwrap();

        let adjacent_before = FractionalIndex::from_bytes(vec![127, 128]).unwrap();
        let adjacent_after = FractionalIndex::from_bytes(vec![128, 128]).unwrap();
        {
            let mut guard = tx.lock().await;
            let tx_ref = guard.as_mut();
            sqlx::query!(
                "UPDATE meta SET priority = $1 WHERE element_id = $2",
                adjacent_before.as_bytes(),
                previous_id.hyphenated()
            )
            .execute(&mut *tx_ref)
            .await
            .unwrap();
            sqlx::query!(
                "UPDATE meta SET priority = $1 WHERE element_id = $2",
                adjacent_after.as_bytes(),
                parent_id.id().hyphenated()
            )
            .execute(&mut *tx_ref)
            .await
            .unwrap();
        }

        // Act

        let inherited = service
            .get_priority_for_new_element(Some(parent_id), policy(Placement::AboveParent))
            .await
            .unwrap();

        // Assert

        let previous_meta = meta_repo.get_by_id(previous_id).await.unwrap();
        let parent_meta = meta_repo.get_by_id(parent_id.id()).await.unwrap();
        let other_meta = meta_repo.get_by_id(other_id.id()).await.unwrap();
        assert!(previous_meta.priority < inherited);
        assert!(inherited < parent_meta.priority);
        assert!(parent_meta.priority < other_meta.priority);
    }

    #[tokio::test]
    async fn get_priorities_for_restore_empty_batch_returns_empty() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;

        // Act

        let actual = service.get_priorities_for_restore(&[]).await.unwrap();

        // Assert

        assert!(actual.is_empty());
    }

    #[tokio::test]
    async fn get_priorities_for_restore_no_other_elements_returns_default() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;

        // Act

        let actual = service
            .get_priorities_for_restore(&[FractionalIndex::default()])
            .await
            .unwrap();

        // Assert

        assert_eq!(vec![FractionalIndex::default()], actual);
    }

    #[tokio::test]
    async fn get_priorities_for_restore_old_range_is_free_fits_between_the_same_neighbors() {
        // Arrange — a gap was left behind by the batch's own old priorities,
        // so it is still free and the new values land right back in it.

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let before = make_folder(FractionalIndex::default());
        let before_priority = before.meta.priority.clone();
        let old_low = FractionalIndex::new_after(&before_priority);
        let old_high = FractionalIndex::new_after(&old_low);
        let after_priority = FractionalIndex::new_after(&old_high);
        let after = make_folder(after_priority.clone());
        folder_repo.create(before).await.unwrap();
        folder_repo.create(after).await.unwrap();

        // Act

        let actual = service
            .get_priorities_for_restore(&[old_low, old_high])
            .await
            .unwrap();

        // Assert

        assert_eq!(2, actual.len());
        assert!(before_priority < actual[0]);
        assert!(actual[0] < actual[1]);
        assert!(actual[1] < after_priority);
    }

    #[tokio::test]
    async fn get_priorities_for_restore_old_range_was_reclaimed_avoids_the_new_owner() {
        // Arrange — while trashed, a live element took the batch's old gap, which splitting the same
        // bounds would reproduce bit for bit.

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;

        let before_priority = FractionalIndex::default();
        let after_priority = FractionalIndex::new_after(&before_priority);
        let old_priority = FractionalIndex::new_between(&before_priority, &after_priority).unwrap();

        let before = make_folder(before_priority.clone());
        let after = make_folder(after_priority.clone());
        let reclaimer = make_folder(old_priority.clone());
        folder_repo.create(before).await.unwrap();
        folder_repo.create(after).await.unwrap();
        folder_repo.create(reclaimer).await.unwrap();

        // Act

        let actual = service
            .get_priorities_for_restore(std::slice::from_ref(&old_priority))
            .await
            .unwrap();

        // Assert

        assert_eq!(1, actual.len());
        assert_ne!(old_priority, actual[0]);
        assert!(before_priority < actual[0]);
        assert!(actual[0] < after_priority);
    }

    #[tokio::test]
    async fn get_priorities_for_new_elements_below_parent_returns_ascending_between_parent_and_next()
     {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 3).await;
        let (parent_id, parent_priority) = queue[0].clone();
        let next_priority = queue[1].1.clone();

        // Act

        let actual = service
            .get_priorities_for_new_elements(Some(parent_id), policy(Placement::BelowParent), 1000)
            .await
            .unwrap();

        // Assert

        assert_eq!(1000, actual.len());
        assert!(actual.windows(2).all(|pair| pair[0] < pair[1]));
        assert!(parent_priority < actual[0]);
        assert!(actual[999] < next_priority);
    }

    #[tokio::test]
    async fn get_priorities_for_new_elements_many_elements_keys_stay_short() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue = make_queue(&folder_repo, 2).await;

        // Act

        let actual = service
            .get_priorities_for_new_elements(
                Some(queue[0].0),
                policy(Placement::BelowParent),
                10_000,
            )
            .await
            .unwrap();

        // Assert

        let longest = actual.iter().map(|key| key.as_bytes().len()).max().unwrap();
        assert!(longest <= 16, "longest key was {longest} bytes");
    }

    #[tokio::test]
    async fn get_priorities_for_new_elements_empty_queue_returns_ascending() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;

        // Act

        let actual = service
            .get_priorities_for_new_elements(None, policy(Placement::BelowParent), 5)
            .await
            .unwrap();

        // Assert

        assert_eq!(5, actual.len());
        assert!(actual.windows(2).all(|pair| pair[0] < pair[1]));
    }

    fn place(element_id: ElementId, position: i64) -> PriorityPlacement {
        PriorityPlacement {
            element_id,
            position,
        }
    }

    #[tokio::test]
    async fn change_priorities_range_moves_elements_as_planned_and_returns_the_old_positions() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let queue = make_queue(&folder_repo, 5).await;
        let [a, b, c, d, e] = [0, 1, 2, 3, 4].map(|index| queue[index].0);
        let change = PriorityChange::Range {
            from: 0.0,
            to: 25.0,
            order: PriorityOrder::Given,
        };

        // Act

        let previous = service.change_priorities(&[e, d], change).await.unwrap();

        // Assert

        let actual = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        assert_eq!(vec![e, d, a, b, c], actual);
        assert_eq!(vec![place(d, 4), place(e, 5)], previous);
    }

    #[tokio::test]
    async fn change_priorities_range_too_narrow_moves_nothing() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let queue = make_queue(&folder_repo, 3).await;
        let before = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        let change = PriorityChange::Range {
            from: 0.0,
            to: 0.0,
            order: PriorityOrder::Given,
        };

        // Act

        let result = service
            .change_priorities(&[queue[2].0, queue[1].0], change)
            .await;

        // Assert

        assert!(matches!(result, Err(PriorityError::RangeTooNarrow)));
        let after = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        assert_eq!(before, after);
    }

    #[tokio::test]
    async fn set_priorities_by_position_scattered_positions_places_each_and_keeps_the_others_in_order()
     {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let queue = make_queue(&folder_repo, 6).await;
        let [a, b, c, d, e, f] = [0, 1, 2, 3, 4, 5].map(|index| queue[index].0);

        // Act

        service
            .set_priorities_by_position(&[place(f, 1), place(e, 2), place(a, 5)])
            .await
            .unwrap();

        // Assert

        let actual = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        assert_eq!(vec![f, e, b, c, a, d], actual);
    }

    #[tokio::test]
    async fn set_priorities_by_position_returned_positions_restores_the_queue() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let queue = make_queue(&folder_repo, 5).await;
        let before = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        let previous = service
            .set_priorities_by_position(&[place(queue[1].0, 4), place(queue[3].0, 5)])
            .await
            .unwrap();
        assert_ne!(
            before,
            meta_repo.get_ids_ordered_by_priority().await.unwrap()
        );

        // Act

        service.set_priorities_by_position(&previous).await.unwrap();

        // Assert

        let actual = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        assert_eq!(before, actual);
    }

    #[tokio::test]
    async fn set_priorities_by_position_colliding_and_out_of_range_positions_keeps_their_order() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let queue = make_queue(&folder_repo, 4).await;
        let [a, b, c, d] = [0, 1, 2, 3].map(|index| queue[index].0);
        let deleted = ElementId::Folder(Uuid::new_v4());

        // Act

        service
            .set_priorities_by_position(&[place(a, 9), place(b, 9), place(deleted, 1)])
            .await
            .unwrap();

        // Assert

        let actual = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        assert_eq!(vec![c, d, a, b], actual);
    }

    #[tokio::test]
    async fn set_priorities_by_position_between_equal_priorities_separates_only_those() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let shared = FractionalIndex::default();
        for _ in 0..2 {
            folder_repo
                .create(make_folder(shared.clone()))
                .await
                .unwrap();
        }
        let bystander = make_folder(FractionalIndex::new_after(&shared));
        let bystander_id = bystander.meta.element_id;
        let bystander_priority = bystander.meta.priority.clone();
        let last = make_folder(FractionalIndex::new_after(&bystander_priority));
        let last_id = last.meta.element_id;
        folder_repo.create(bystander).await.unwrap();
        folder_repo.create(last).await.unwrap();

        // Act

        service
            .set_priorities_by_position(&[place(last_id, 2)])
            .await
            .unwrap();

        // Assert

        let actual = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        assert_eq!(4, actual.len());
        assert_eq!(last_id, actual[1]);
        let bystander = meta_repo.get_by_id(bystander_id.id()).await.unwrap();
        assert_eq!(bystander_priority, bystander.priority);
    }

    #[tokio::test]
    async fn set_priorities_by_position_element_keeping_its_place_keeps_its_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PriorityService>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let queue: Vec<ElementId> = make_queue(&folder_repo, 4)
            .await
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        let before = meta_repo.get_priorities_ordered().await.unwrap();

        // Act

        service
            .set_priorities_by_position(&[place(queue[0], 1), place(queue[3], 2)])
            .await
            .unwrap();

        // Assert

        let ids = meta_repo.get_ids_ordered_by_priority().await.unwrap();
        let after = meta_repo.get_priorities_ordered().await.unwrap();
        assert_eq!(vec![queue[0], queue[3], queue[1], queue[2]], ids);
        assert_eq!(before[..3], [&after[..1], &after[2..]].concat());
    }

    #[test]
    fn longest_ascending_mixed_order_returns_the_longest_run_within_the_bounds() {
        // Arrange

        let keys = spread(None, None, 6).unwrap();
        let mixed = [&keys[0], &keys[3], &keys[1], &keys[2], &keys[5], &keys[4]];

        // Act

        let actual = longest_ascending(&mixed, Some(&keys[0]), Some(&keys[5]));

        // Assert

        assert_eq!(vec![2, 3, 5], actual);
    }
}
