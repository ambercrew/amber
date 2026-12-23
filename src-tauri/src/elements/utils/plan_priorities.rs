use std::collections::{HashMap, HashSet};

use crate::elements::services::priority_service::PriorityInfo;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::priority_change::{PriorityChange, PriorityOrder};
use crate::elements::value_objects::priority_plan::{PlannedPriority, PriorityPlan};

/// An element and its 1-based position.
type Placed = (ElementId, i64);

/// The 1-based position of the existing element nearest to `percentile` in a queue of `total`.
pub fn position_at_percentile(percentile: f64, total: i64) -> i64 {
    let last = (total - 1).max(0);
    (percentile.clamp(0.0, 100.0) * last as f64 / 100.0).round() as i64 + 1
}

/// Where `change` puts `element_ids` in `queue`, which is in priority order. Skips those not in it.
pub fn plan_priorities(
    queue: &[ElementId],
    element_ids: &[ElementId],
    change: PriorityChange,
) -> PriorityPlan {
    let total = queue.len() as i64;
    let positions: HashMap<ElementId, i64> = queue.iter().copied().zip(1..).collect();
    let mut seen = HashSet::new();
    let mut elements: Vec<Placed> = element_ids
        .iter()
        .filter(|id| seen.insert(**id))
        .filter_map(|id| Some((*id, *positions.get(id)?)))
        .collect();
    if !matches!(
        change,
        PriorityChange::Range {
            order: PriorityOrder::Given,
            ..
        }
    ) {
        elements.sort_by_key(|(_, position)| *position);
    }

    let targets = match change {
        PriorityChange::Range { from, to, .. } => {
            let first = position_at_percentile(from, total);
            let last = position_at_percentile(to, total);
            match spread_evenly(elements.len() as i64, first, last) {
                Some(targets) => targets,
                None => return smallest_fitting_range(elements.len() as i64, first, total),
            }
        }
        PriorityChange::Raise { percent } => scale(&elements, 1.0 - percent / 100.0, total),
        PriorityChange::Lower { percent } => scale(&elements, 1.0 + percent / 100.0, total),
    };

    PriorityPlan::Fits(
        elements
            .into_iter()
            .zip(targets)
            .map(|((element_id, before), after)| PlannedPriority {
                element_id,
                before: PriorityInfo::at(before, total),
                after: PriorityInfo::at(after, total),
            })
            .collect(),
    )
}

/// `count` positions from `first` to `last`, a single one in the middle; `None` when they don't fit.
fn spread_evenly(count: i64, first: i64, last: i64) -> Option<Vec<i64>> {
    if last - first + 1 < count {
        return None;
    }
    if count == 1 {
        return Some(vec![((first + last) as f64 / 2.0).round() as i64]);
    }
    let step = (last - first) as f64 / (count - 1) as f64;
    Some(
        (0..count)
            .map(|index| (first as f64 + index as f64 * step).round() as i64)
            .collect(),
    )
}

fn smallest_fitting_range(count: i64, first: i64, total: i64) -> PriorityPlan {
    let first = first.min(total - count + 1);
    PriorityPlan::TooNarrow {
        from: PriorityInfo::at(first, total).percentile,
        to: PriorityInfo::at(first + count - 1, total).percentile,
    }
}

/// Every position multiplied by `factor`: elements landing on the same one line up behind the first, or
/// before the end of the queue.
fn scale(elements: &[Placed], factor: f64, total: i64) -> Vec<i64> {
    let mut previous = 0;
    elements
        .iter()
        .enumerate()
        .map(|(index, (_, position))| {
            let behind = (elements.len() - 1 - index) as i64;
            previous =
                ((*position as f64 * factor).round() as i64).clamp(previous + 1, total - behind);
            previous
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use super::*;

    /// 101 elements, so position `n` is at `n - 1` percent.
    fn queue() -> Vec<ElementId> {
        (0..101).map(|_| ElementId::Card(Uuid::new_v4())).collect()
    }

    fn at(queue: &[ElementId], positions: &[usize]) -> Vec<ElementId> {
        positions
            .iter()
            .map(|position| queue[position - 1])
            .collect()
    }

    fn range(from: f64, to: f64, order: PriorityOrder) -> PriorityChange {
        PriorityChange::Range { from, to, order }
    }

    /// Each planned element's old and new position.
    fn moves(plan: PriorityPlan) -> Vec<(i64, i64)> {
        match plan {
            PriorityPlan::Fits(planned) => planned
                .iter()
                .map(|item| (item.before.position, item.after.position))
                .collect(),
            PriorityPlan::TooNarrow { .. } => panic!("expected the elements to fit"),
        }
    }

    #[test]
    fn plan_priorities_range_by_current_priority_spaces_elements_evenly() {
        // Arrange

        let queue = queue();
        let ids = at(&queue, &[90, 50, 60]);

        // Act

        let plan = plan_priorities(
            &queue,
            &ids,
            range(10.0, 30.0, PriorityOrder::CurrentPriority),
        );

        // Assert

        assert_eq!(vec![(50, 11), (60, 21), (90, 31)], moves(plan));
    }

    #[test]
    fn plan_priorities_range_as_given_keeps_the_given_order() {
        // Arrange

        let queue = queue();
        let ids = at(&queue, &[90, 50]);

        // Act

        let plan = plan_priorities(&queue, &ids, range(0.0, 10.0, PriorityOrder::Given));

        // Assert

        assert_eq!(vec![(90, 1), (50, 11)], moves(plan));
    }

    #[test]
    fn plan_priorities_range_single_element_goes_in_the_middle() {
        // Arrange

        let queue = queue();
        let ids = at(&queue, &[90]);

        // Act

        let plan = plan_priorities(&queue, &ids, range(10.0, 30.0, PriorityOrder::Given));

        // Assert

        assert_eq!(vec![(90, 21)], moves(plan));
    }

    #[test]
    fn plan_priorities_range_too_narrow_suggests_one_that_fits() {
        // Arrange

        let queue = queue();
        let ids = at(&queue, &[1, 2, 3]);
        let plan = |from, to| {
            plan_priorities(
                &queue,
                &ids,
                range(from, to, PriorityOrder::CurrentPriority),
            )
        };

        // Act

        let near_front = plan(10.0, 11.0);
        let at_end = plan(100.0, 100.0);

        // Assert

        let suggestion = |from, to| PriorityPlan::TooNarrow { from, to };
        assert_eq!(suggestion(10.0, 12.0), near_front);
        assert_eq!(suggestion(98.0, 100.0), at_end);
        assert_eq!(3, moves(plan(98.0, 100.0)).len());
    }

    #[test]
    fn plan_priorities_raise_by_half_halves_positions_and_keeps_the_order() {
        // Arrange

        let queue = queue();
        let ids = at(&queue, &[80, 1, 2]);

        // Act

        let plan = plan_priorities(&queue, &ids, PriorityChange::Raise { percent: 50.0 });

        // Assert

        assert_eq!(vec![(1, 1), (2, 2), (80, 40)], moves(plan));
    }

    #[test]
    fn plan_priorities_lower_past_the_end_lines_elements_up_there() {
        // Arrange

        let queue = queue();
        let ids = at(&queue, &[80, 90, 20]);

        // Act

        let plan = plan_priorities(&queue, &ids, PriorityChange::Lower { percent: 50.0 });

        // Assert

        assert_eq!(vec![(20, 30), (80, 100), (90, 101)], moves(plan));
    }

    #[test]
    fn plan_priorities_deleted_and_repeated_ids_are_skipped() {
        // Arrange

        let queue = queue();
        let mut ids = at(&queue, &[50, 50]);
        ids.push(ElementId::Card(Uuid::new_v4()));

        // Act

        let plan = plan_priorities(&queue, &ids, PriorityChange::Raise { percent: 0.0 });

        // Assert

        assert_eq!(vec![(50, 50)], moves(plan));
    }
}
