use async_trait::async_trait;
use thiserror::Error;

use crate::common::repository_error::RepositoryError;
use crate::elements::dto::learning_asset_parts_preview_dto::LearningAssetPartsPreviewRequestDto;
use crate::elements::dto::split_learning_asset_dto::SplitLearningAssetRequestDto;
use crate::elements::services::element_creation_service::ElementCreationError;
use crate::elements::services::priority_service::PriorityError;
use crate::elements::value_objects::learning_asset_parts_preview::LearningAssetPartsPreview;
use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingError;
use crate::study::services::profile_resolution_service::ProfileResolutionError;

/// Splits a learning asset into parts, each a learning asset of its own. A part isn't a `LearningAssetSplit`,
/// which is only how one asset's content is stored.
#[async_trait]
pub trait LearningAssetPartsService: Send + Sync {
    /// The parts the asset would be split into; none for a PDF, which has no text stored.
    async fn preview(
        &self,
        dto: LearningAssetPartsPreviewRequestDto,
    ) -> Result<LearningAssetPartsPreview, RepositoryError>;

    /// Copies each chosen part into a learning asset under the original, which stays whole and is finished.
    async fn split(&self, dto: SplitLearningAssetRequestDto)
    -> Result<(), LearningAssetPartsError>;
}

#[derive(Debug, Error)]
pub enum LearningAssetPartsError {
    #[error("There are no parts to make")]
    NoParts,

    #[error("The text has changed since the parts were shown. Try splitting it again.")]
    UnknownPart,

    #[error(transparent)]
    Repository(#[from] RepositoryError),

    #[error(transparent)]
    Creation(#[from] ElementCreationError),

    #[error(transparent)]
    Priority(#[from] PriorityError),

    #[error(transparent)]
    ProfileResolution(#[from] ProfileResolutionError),

    #[error(transparent)]
    Scheduling(#[from] LearningAssetSchedulingError),
}
