use std::sync::Arc;

use injector::injector::Injector;
use tauri::State;
use uuid::Uuid;

use crate::common::api_error::ApiError;
use crate::infrastructure::extensions::unit_of_work::UnitOfWorkExt;
use crate::infrastructure::extensions::write_scope::WriteScopeExt;
use crate::saved_queries::dto::saved_query_create_request_dto::SavedQueryCreateRequestDto;
use crate::saved_queries::dto::saved_query_filter_dto::SavedQueryFilterDto;
use crate::saved_queries::dto::saved_query_rename_request_dto::SavedQueryRenameRequestDto;
use crate::saved_queries::dto::saved_query_response_dto::SavedQueryResponseDto;
use crate::saved_queries::dto::saved_query_update_filters_request_dto::SavedQueryUpdateFiltersRequestDto;
use crate::saved_queries::services::saved_query_service::SavedQueryService;

#[tauri::command]
pub async fn list_saved_queries(
    injector: State<'_, Arc<Injector>>,
) -> Result<Vec<SavedQueryResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let saved_queries = scope
        .resolve::<dyn SavedQueryService>()
        .await
        .list_saved_queries()
        .await?;
    Ok(saved_queries
        .into_iter()
        .map(SavedQueryResponseDto::from)
        .collect())
}

#[tauri::command]
pub async fn get_saved_query_filters(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
) -> Result<Vec<SavedQueryFilterDto>, ApiError> {
    let scope = injector.start_scope();
    let filters = scope
        .resolve::<dyn SavedQueryService>()
        .await
        .get_saved_query_filters(id)
        .await?;
    Ok(filters.into_iter().map(SavedQueryFilterDto::from).collect())
}

#[tauri::command]
pub async fn create_saved_query(
    injector: State<'_, Arc<Injector>>,
    dto: SavedQueryCreateRequestDto,
) -> Result<SavedQueryResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let filters = dto.filters.into_iter().map(Into::into).collect();
    let saved_query = scope
        .resolve::<dyn SavedQueryService>()
        .await
        .create_saved_query(dto.name, filters, dto.sort, dto.columns)
        .await?;
    scope.save_changes().await?;
    Ok(saved_query.into())
}

#[tauri::command]
pub async fn rename_saved_query(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
    dto: SavedQueryRenameRequestDto,
) -> Result<SavedQueryResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let saved_query = scope
        .resolve::<dyn SavedQueryService>()
        .await
        .rename_saved_query(id, dto.name)
        .await?;
    scope.save_changes().await?;
    Ok(saved_query.into())
}

#[tauri::command]
pub async fn update_saved_query_filters(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
    dto: SavedQueryUpdateFiltersRequestDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    let filters = dto.filters.into_iter().map(Into::into).collect();
    scope
        .resolve::<dyn SavedQueryService>()
        .await
        .update_saved_query_filters(id, filters, dto.sort, dto.columns)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn duplicate_saved_query(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
) -> Result<SavedQueryResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let saved_query = scope
        .resolve::<dyn SavedQueryService>()
        .await
        .duplicate_saved_query(id)
        .await?;
    scope.save_changes().await?;
    Ok(saved_query.into())
}

#[tauri::command]
pub async fn delete_saved_query(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn SavedQueryService>()
        .await
        .delete_saved_query(id)
        .await?;
    scope.save_changes().await?;
    Ok(())
}
