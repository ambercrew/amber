use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::recall::entities::recall_checkpoint::RecallCheckpoint;

#[async_trait]
pub trait RecallCheckpointRepository: Send + Sync {
    /// Every checkpoint saved for the learning asset, in no particular order.
    async fn get_all(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<RecallCheckpoint>, RepositoryError>;
    /// Saves the checkpoint, writing nothing when it's saved as it is.
    async fn save(&self, checkpoint: &RecallCheckpoint) -> Result<(), RepositoryError>;
}
