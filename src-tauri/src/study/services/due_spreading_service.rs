use async_trait::async_trait;
use chrono::NaiveDate;
use thiserror::Error;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::services::card_grading_service::GradeCardError;
use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingError;
use crate::study::value_objects::spread_due::SpreadDue;

/// How many elements a spread makes due, and on each of its days.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DueSpreadPlan {
    pub count: usize,
    /// Those that aren't active, so they're never due: folders, suspended and finished elements.
    pub skipped: usize,
    pub least_per_day: usize,
    pub most_per_day: usize,
}

#[async_trait]
pub trait DueSpreadingService: Send + Sync {
    /// What `spread` would do with `element_ids` over `days` days.
    async fn plan(
        &self,
        element_ids: &[ElementId],
        days: u32,
    ) -> Result<DueSpreadPlan, DueSpreadingError>;

    /// Makes the active ones among `element_ids` due evenly over `days` days from `first_day`, the highest
    /// priority first. Returns what it changed, for `undo_spread`.
    async fn spread(
        &self,
        element_ids: &[ElementId],
        first_day: NaiveDate,
        days: u32,
    ) -> Result<Vec<SpreadDue>, DueSpreadingError>;

    /// Gives back the previous due dates, but leaves alone what was finished, graded or made due another
    /// day since the spread.
    async fn undo_spread(&self, spread_dues: &[SpreadDue]) -> Result<(), DueSpreadingError>;
}

#[derive(Debug, Error)]
pub enum DueSpreadingError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),

    #[error(transparent)]
    Card(#[from] GradeCardError),

    #[error(transparent)]
    LearningAsset(#[from] LearningAssetSchedulingError),
}
