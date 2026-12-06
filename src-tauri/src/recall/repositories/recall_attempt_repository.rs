use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::recall::entities::recall_attempt::RecallAttempt;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;

#[async_trait]
pub trait RecallAttemptRepository: Send + Sync {
    /// Every attempt at the learning asset's checkpoints, each checkpoint's in order.
    async fn get_all(&self, learning_asset_id: Uuid)
    -> Result<Vec<RecallAttempt>, RepositoryError>;
    /// The keys of the learning asset's sections with an attempt, without loading the attempts.
    async fn get_attempted_keys(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<SectionKey>, RepositoryError>;
    /// Saves the attempt, replacing the one saved with its number.
    async fn save(&self, attempt: &RecallAttempt) -> Result<(), RepositoryError>;
    /// Deletes the checkpoint's attempts numbered `from` or more.
    async fn delete_from(&self, section_id: &SectionId, from: u32) -> Result<(), RepositoryError>;
}
