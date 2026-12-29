use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::study::entities::learning_asset_review::LearningAssetReview;
use crate::study::value_objects::due_element::DueElement;
use crate::study::value_objects::due_window::DueWindow;

#[async_trait]
pub trait LearningAssetReviewRepository: Send + Sync {
    async fn get_by_element_id(
        &self,
        element_id: Uuid,
    ) -> Result<Option<LearningAssetReview>, RepositoryError>;

    /// The subset of `element_ids` whose review is finished.
    async fn finished_among(&self, element_ids: &[Uuid]) -> Result<Vec<Uuid>, RepositoryError>;

    /// Clears `finished_at` on the finished ones among `element_ids`, also moving `due` when given; returns those changed.
    async fn unfinish_many(
        &self,
        element_ids: &[Uuid],
        due: Option<DateTime<Utc>>,
    ) -> Result<Vec<Uuid>, RepositoryError>;

    /// Makes the ones among `element_ids` due before `day` due then, leaving the finished ones alone.
    async fn move_overdue_to(
        &self,
        element_ids: &[Uuid],
        day: DateTime<Utc>,
    ) -> Result<(), RepositoryError>;

    /// Creates the review row if it doesn't exist yet, otherwise updates it in place.
    async fn upsert(&self, review: &LearningAssetReview) -> Result<(), RepositoryError>;

    /// LearningAssets/extracts due within `window`, including elements that have never
    /// been reviewed, with their name and priority. Finished elements are excluded.
    async fn get_due_elements(&self, window: DueWindow)
    -> Result<Vec<DueElement>, RepositoryError>;
}
