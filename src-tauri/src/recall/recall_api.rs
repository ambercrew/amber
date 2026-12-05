use std::sync::Arc;

use injector::injector::Injector;
use tauri::State;
use uuid::Uuid;

use crate::common::api_error::ApiError;
use crate::infrastructure::extensions::unit_of_work::UnitOfWorkExt;
use crate::infrastructure::extensions::write_scope::WriteScopeExt;
use crate::recall::dto::recall_checkpoint_dto::{
    RecallCheckpointResponseDto, SaveRecallCheckpointRequestDto,
};
use crate::recall::dto::recall_section_dto::RecallSectionResponseDto;
use crate::recall::services::recall_checkpoint_service::RecallCheckpointService;
use crate::recall::services::recall_section_service::RecallSectionService;

/// The sections of the learning asset that get a recall checkpoint, placed the first time they're asked for.
#[tauri::command]
pub async fn get_recall_sections(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<Vec<RecallSectionResponseDto>, ApiError> {
    // Read first, as most looks find them placed; parsing holds no write lock, and only saving takes one.
    let update = {
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn RecallSectionService>().await;
        if let Some(sections) = service.get_placed_sections(learning_asset_id).await? {
            return Ok(sections
                .into_iter()
                .map(RecallSectionResponseDto::from)
                .collect());
        }
        service.prepare_placement(learning_asset_id).await?
    };
    let scope = injector.start_write_scope().await?;
    let sections = scope
        .resolve::<dyn RecallSectionService>()
        .await
        .save_placement(update)
        .await?;
    scope.save_changes().await?;
    Ok(sections
        .into_iter()
        .map(RecallSectionResponseDto::from)
        .collect())
}

#[tauri::command]
pub async fn get_recall_checkpoints(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<Vec<RecallCheckpointResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let checkpoints = scope
        .resolve::<dyn RecallCheckpointService>()
        .await
        .get_checkpoints(learning_asset_id)
        .await?;
    Ok(checkpoints
        .into_iter()
        .map(RecallCheckpointResponseDto::from)
        .collect())
}

#[tauri::command]
pub async fn save_recall_checkpoint(
    injector: State<'_, Arc<Injector>>,
    dto: SaveRecallCheckpointRequestDto,
) -> Result<(), ApiError> {
    let attempt_count = dto.attempt_count;
    let (checkpoint, changed_attempts) = dto.into_checkpoint_and_attempts();
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn RecallCheckpointService>()
        .await
        .save(&checkpoint, &changed_attempts, attempt_count)
        .await?;
    scope.save_changes().await?;
    Ok(())
}
