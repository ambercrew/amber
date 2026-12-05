use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::recall::entities::recall_section_start::RecallSectionStart;
use crate::recall::value_objects::recall_section_settings::RecallSectionSettings;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::stale_split::StaleSplit;

#[async_trait]
pub trait RecallSectionRepository: Send + Sync {
    /// The settings the learning asset's sections were placed with; `None` before they were.
    async fn get_settings(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Option<RecallSectionSettings>, RepositoryError>;
    /// Saves the settings, writing nothing when they're saved as they are.
    async fn save_settings(
        &self,
        learning_asset_id: Uuid,
        settings: RecallSectionSettings,
    ) -> Result<(), RepositoryError>;
    /// Where each of the learning asset's sections starts, in document order.
    async fn get_starts(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<RecallSectionStart>, RepositoryError>;
    /// Saves the starts, writing nothing for one saved as it is.
    async fn save_starts(&self, starts: &[RecallSectionStart]) -> Result<(), RepositoryError>;
    async fn delete_starts(&self, ids: &[SectionId]) -> Result<(), RepositoryError>;
    /// The splits edited since the sections were placed or last matched again, by `seq`.
    async fn get_stale_splits(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<StaleSplit>, RepositoryError>;
    /// Clears the splits, keeping any edited again since they were read.
    async fn clear_stale_splits(
        &self,
        learning_asset_id: Uuid,
        splits: &[StaleSplit],
    ) -> Result<(), RepositoryError>;
}
