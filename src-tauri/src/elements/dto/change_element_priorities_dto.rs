use serde::{Deserialize, Serialize};

use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::priority_change::PriorityChange;
use crate::elements::value_objects::priority_plan::{PlannedPriority, PriorityPlan};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeElementPrioritiesRequestDto {
    pub element_ids: Vec<ElementId>,
    pub change: PriorityChange,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewElementPrioritiesRequestDto {
    pub element_ids: Vec<ElementId>,
    pub change: PriorityChange,
    /// How many elements to list from each end of the plan, as it can hold every element.
    pub listed_at_each_end: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PercentileRangeDto {
    pub from: f64,
    pub to: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedPriorityDto {
    pub element_id: ElementId,
    /// Percentiles, as is `after`.
    pub before: f64,
    pub after: f64,
}

#[derive(Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum PriorityPlanResponseDto {
    Fits {
        /// The elements at the front of the plan, or all of them when there are few.
        first: Vec<PlannedPriorityDto>,
        /// How many between `first` and `last` aren't listed.
        hidden: usize,
        last: Vec<PlannedPriorityDto>,
        before: PercentileRangeDto,
        after: PercentileRangeDto,
        changes_anything: bool,
    },
    TooNarrow {
        suggestion: PercentileRangeDto,
    },
}

impl PriorityPlanResponseDto {
    pub fn new(plan: PriorityPlan, listed_at_each_end: usize) -> Self {
        let planned = match plan {
            PriorityPlan::TooNarrow { from, to } => {
                return Self::TooNarrow {
                    suggestion: PercentileRangeDto { from, to },
                };
            }
            PriorityPlan::Fits(planned) => planned,
        };
        let hidden = planned.len().saturating_sub(2 * listed_at_each_end);
        let (first, last) = if hidden > 0 {
            (
                &planned[..listed_at_each_end],
                &planned[planned.len() - listed_at_each_end..],
            )
        } else {
            (&planned[..], &[][..])
        };
        Self::Fits {
            first: to_dtos(first),
            hidden,
            last: to_dtos(last),
            before: outermost(planned.iter().map(|item| item.before.percentile)),
            after: outermost(planned.iter().map(|item| item.after.percentile)),
            changes_anything: planned
                .iter()
                .any(|item| item.before.position != item.after.position),
        }
    }
}

fn to_dtos(planned: &[PlannedPriority]) -> Vec<PlannedPriorityDto> {
    planned
        .iter()
        .map(|item| PlannedPriorityDto {
            element_id: item.element_id,
            before: item.before.percentile,
            after: item.after.percentile,
        })
        .collect()
}

fn outermost(percentiles: impl Iterator<Item = f64> + Clone) -> PercentileRangeDto {
    PercentileRangeDto {
        from: percentiles.clone().reduce(f64::min).unwrap_or_default(),
        to: percentiles.reduce(f64::max).unwrap_or_default(),
    }
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use super::*;
    use crate::elements::services::priority_service::PriorityInfo;

    #[test]
    fn new_many_elements_lists_both_ends_and_counts_the_rest() {
        // Arrange

        // Reversed, from 0-40% to 60-100%.
        let planned = (1..=5)
            .map(|position| PlannedPriority {
                element_id: ElementId::Card(Uuid::new_v4()),
                before: PriorityInfo::at(6 - position, 11),
                after: PriorityInfo::at(6 + position, 11),
            })
            .collect();

        // Act

        let actual = PriorityPlanResponseDto::new(PriorityPlan::Fits(planned), 2);

        // Assert

        let PriorityPlanResponseDto::Fits {
            first,
            hidden,
            last,
            before,
            after,
            changes_anything,
        } = actual
        else {
            panic!("expected a plan that fits");
        };
        assert_eq!((2, 1, 2), (first.len(), hidden, last.len()));
        assert_eq!((60.0, 100.0), (first[0].after, last[1].after));
        assert_eq!((0.0, 40.0), (before.from, before.to));
        assert_eq!((60.0, 100.0), (after.from, after.to));
        assert!(changes_anything);
    }
}
