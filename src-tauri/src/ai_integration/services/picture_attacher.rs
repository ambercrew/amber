use async_trait::async_trait;
use thiserror::Error;

use crate::assets::value_objects::asset_id::AssetId;
use crate::common::repository_error::RepositoryError;
use crate::database::transaction_manager::TransactionManagerError;

#[derive(Error, Debug)]
pub enum PictureAttacherError {
    #[error("This picture can't be read. Use a PNG, JPEG, WebP, GIF or SVG picture.")]
    Unreadable,
    #[error("This picture isn't on this device yet. Sync, then try again.")]
    Missing,
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error(transparent)]
    TransactionManager(#[from] TransactionManagerError),
}

#[async_trait]
pub trait PictureAttacher: Send + Sync {
    /// Stores the picture behind `src`, a `data:image/` URI or an asset's, as the AI can be sent it.
    async fn attach(&self, src: &str) -> Result<AssetId, PictureAttacherError>;
}
