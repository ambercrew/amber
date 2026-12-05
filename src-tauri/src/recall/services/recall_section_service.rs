use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::value_objects::recall_section::RecallSection;
use crate::recall::value_objects::recall_section_update::RecallSectionUpdate;
use crate::study::services::profile_resolution_service::ProfileResolutionError;

#[async_trait]
pub trait RecallSectionService: Send + Sync {
    /// The learning asset's sections worth a recall checkpoint, as placed, or `None` when they must be
    /// placed (first shown, or new recall settings) or matched again after edits first; reads only.
    async fn get_placed_sections(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Option<Vec<RecallSection>>, ProfileResolutionError>;

    /// Works out where the sections start now, reading only, so the parsing holds no write lock.
    async fn prepare_placement(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<RecallSectionUpdate, ProfileResolutionError>;

    /// Saves the update, or one worked out again when another was saved since, and returns the sections.
    async fn save_placement(
        &self,
        update: RecallSectionUpdate,
    ) -> Result<Vec<RecallSection>, ProfileResolutionError>;

    /// The blocks of the section from `start` (its heading) to `end`, as saved.
    async fn get_section_blocks(
        &self,
        learning_asset_id: Uuid,
        start: ReadingPosition,
        end: ReadingPosition,
    ) -> Result<Vec<LearningAssetBlock>, RepositoryError>;
}
