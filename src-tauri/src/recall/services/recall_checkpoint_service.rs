use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::recall::entities::recall_attempt::RecallAttempt;
use crate::recall::entities::recall_checkpoint::RecallCheckpoint;

#[async_trait]
pub trait RecallCheckpointService: Send + Sync {
    /// Every checkpoint saved for the learning asset, each with its attempts in order.
    async fn get_checkpoints(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<(RecallCheckpoint, Vec<RecallAttempt>)>, RepositoryError>;

    /// Saves the checkpoint and its `changed_attempts`, and deletes any attempt past `attempt_count`.
    async fn save(
        &self,
        checkpoint: &RecallCheckpoint,
        changed_attempts: &[RecallAttempt],
        attempt_count: u32,
    ) -> Result<(), RepositoryError>;
}
