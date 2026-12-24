use std::sync::Arc;

use base64::{Engine as _, engine::general_purpose};
use tauri::State;
use uuid::Uuid;

use crate::common::api_error::ApiError;
use crate::elements::dto::any_element_dto::{AnyElementDto, MetaResponseDto};
use crate::elements::dto::change_element_priorities_dto::{
    ChangeElementPrioritiesRequestDto, PreviewElementPrioritiesRequestDto, PriorityPlanResponseDto,
};
use crate::elements::dto::create_card_dto::CreateCardDto;
use crate::elements::dto::create_extract_dto::CreateExtractDto;
use crate::elements::dto::create_folder_dto::CreateFolderDto;
use crate::elements::dto::create_learning_asset_dto::CreateLearningAssetDto;
use crate::elements::dto::element_details_dto::ElementDetailsResponseDto;
use crate::elements::dto::find_learning_asset_anchor_dto::FindLearningAssetAnchorRequestDto;
use crate::elements::dto::learning_asset_heading_dto::LearningAssetHeadingDto;
use crate::elements::dto::learning_asset_mark_dto::{
    ClearLearningAssetMarkRequestDto, LearningAssetMarkResponseDto, SetLearningAssetMarkRequestDto,
};
use crate::elements::dto::learning_asset_parts_preview_dto::{
    LearningAssetPartsPreviewRequestDto, LearningAssetPartsPreviewResponseDto,
};
use crate::elements::dto::learning_asset_split_id_dto::LearningAssetSplitIdDto;
use crate::elements::dto::learning_asset_split_meta_dto::LearningAssetSplitMetaDto;
use crate::elements::dto::learning_asset_split_text_dto::LearningAssetSplitTextDto;
use crate::elements::dto::move_element_dto::{
    MoveElementRequestDto, MoveElementResponseDto, MoveElementsBulkRequestDto,
    MoveElementsBulkResponseDto,
};
use crate::elements::dto::new_element_priority_dto::NewElementPriorityResponseDto;
use crate::elements::dto::pdf_bytes_dto::PdfBytesDto;
use crate::elements::dto::pdf_highlights_dto::{PdfHighlightsDto, UpdatePdfHighlightsDto};
use crate::elements::dto::priority_neighbors_dto::PriorityNeighborsResponseDto;
use crate::elements::dto::resolve_priority_dto::{
    ResolvePriorityRequestDto, ResolvedPriorityResponseDto,
};
use crate::elements::dto::set_card_type_dto::SetCardTypeDto;
use crate::elements::dto::set_element_priorities_dto::{
    PriorityPlacementDto, SetElementPrioritiesRequestDto,
};
use crate::elements::dto::split_learning_asset_dto::SplitLearningAssetRequestDto;
use crate::elements::dto::tag_dto::TagResponseDto;
use crate::elements::dto::tree_dto::NodeDto;
use crate::elements::dto::update_card_dto::UpdateCardDto;
use crate::elements::dto::update_extract_dto::UpdateExtractDto;
use crate::elements::dto::update_learning_asset_dto::UpdateLearningAssetDto;
use crate::elements::dto::update_read_point_dto::UpdateReadPointDto;
use crate::elements::entities::learning_asset_mark::LearningAssetMark;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::extract_repository::ExtractRepository;
use crate::elements::repositories::folder_repository::FolderRepository;
use crate::elements::repositories::learning_asset_mark_repository::LearningAssetMarkRepository;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::element_content_service::ElementContentService;
use crate::elements::services::element_creation_service::ElementCreationService;
use crate::elements::services::element_details_service::ElementDetailsService;
use crate::elements::services::element_move_service::ElementMoveService;
use crate::elements::services::element_naming_service::ElementNamingService;
use crate::elements::services::element_tree_service::ElementTreeService;
use crate::elements::services::learning_asset_parts_service::LearningAssetPartsService;
use crate::elements::services::pdf_highlights_service::PdfHighlightsService;
use crate::elements::services::priority_service::PriorityService;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::name_source::NameSource;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::infrastructure::extensions::unit_of_work::UnitOfWorkExt;
use crate::infrastructure::extensions::write_scope::WriteScopeExt;
use crate::study::services::profile_resolution_service::ProfileResolutionService;
use injector::injector::Injector;

#[tauri::command]
pub async fn get_element_tree(
    injector: State<'_, Arc<Injector>>,
) -> Result<Vec<NodeDto>, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn ElementTreeService>()
        .await
        .get_element_tree()
        .await?;
    Ok(result)
}

#[tauri::command]
pub async fn rename_element(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    new_name: String,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn MetaRepository>()
        .await
        .rename(element_id, new_name)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn set_element_name_source(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    name_source: NameSource,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementNamingService>()
        .await
        .set_name_source(element_id, name_source)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn create_folder(
    injector: State<'_, Arc<Injector>>,
    dto: CreateFolderDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementCreationService>()
        .await
        .create_folder(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn create_learning_asset(
    injector: State<'_, Arc<Injector>>,
    dto: CreateLearningAssetDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementCreationService>()
        .await
        .create_learning_asset(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn create_extract(
    injector: State<'_, Arc<Injector>>,
    mut dto: CreateExtractDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    let parent = dto.meta.parent;
    let pdf_regions = std::mem::take(&mut dto.pdf_regions);
    scope
        .resolve::<dyn ElementCreationService>()
        .await
        .create_extract(dto)
        .await?;
    // Keep a captured figure and its source region in the same transaction.
    scope
        .resolve::<dyn PdfHighlightsService>()
        .await
        .add_capture_regions(parent, pdf_regions)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn element_exists(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<bool, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn MetaRepository>()
        .await
        .exists(element_id)
        .await?;
    Ok(result)
}

#[tauri::command]
pub async fn get_element_name(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<String, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn MetaRepository>()
        .await
        .get_name(element_id)
        .await?;
    Ok(result)
}

#[tauri::command]
pub async fn create_card(
    injector: State<'_, Arc<Injector>>,
    dto: CreateCardDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementCreationService>()
        .await
        .create_card(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn update_learning_asset(
    injector: State<'_, Arc<Injector>>,
    dto: UpdateLearningAssetDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementContentService>()
        .await
        .update_learning_asset(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn get_learning_asset_split_manifest(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<Vec<LearningAssetSplitMetaDto>, ApiError> {
    let scope = injector.start_scope();
    let manifest = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .get_split_manifest(learning_asset_id)
        .await?;
    Ok(manifest
        .into_iter()
        .map(LearningAssetSplitMetaDto::from)
        .collect())
}

#[tauri::command]
pub async fn get_learning_asset_split_texts(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<Vec<LearningAssetSplitTextDto>, ApiError> {
    let scope = injector.start_scope();
    let texts = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .get_split_texts(learning_asset_id)
        .await?;
    Ok(texts
        .into_iter()
        .map(LearningAssetSplitTextDto::from)
        .collect())
}

#[tauri::command]
pub async fn get_learning_asset_headings(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<Vec<LearningAssetHeadingDto>, ApiError> {
    let scope = injector.start_scope();
    let headings = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .get_headings(learning_asset_id)
        .await?;
    Ok(headings
        .into_iter()
        .map(LearningAssetHeadingDto::from)
        .collect())
}

#[tauri::command]
pub async fn preview_learning_asset_parts(
    injector: State<'_, Arc<Injector>>,
    dto: LearningAssetPartsPreviewRequestDto,
) -> Result<LearningAssetPartsPreviewResponseDto, ApiError> {
    let scope = injector.start_scope();
    let preview = scope
        .resolve::<dyn LearningAssetPartsService>()
        .await
        .preview(dto)
        .await?;
    Ok(preview.into())
}

#[tauri::command]
pub async fn split_learning_asset(
    injector: State<'_, Arc<Injector>>,
    dto: SplitLearningAssetRequestDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn LearningAssetPartsService>()
        .await
        .split(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

/// Where in the learning asset the highlights that became `element_id` are: the first block in each split, in order.
#[tauri::command]
pub async fn find_learning_asset_highlights(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
    element_id: Uuid,
) -> Result<Vec<ReadingPosition>, ApiError> {
    let scope = injector.start_scope();
    let positions = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .find_highlights(learning_asset_id, element_id)
        .await?;
    Ok(positions)
}

/// Where the block an imported in-document link (`#anchor`) points to is, or `None` when no split holds it.
#[tauri::command]
pub async fn find_learning_asset_anchor(
    injector: State<'_, Arc<Injector>>,
    dto: FindLearningAssetAnchorRequestDto,
) -> Result<Option<ReadingPosition>, ApiError> {
    let scope = injector.start_scope();
    let position = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .find_anchor(dto.learning_asset_id, &dto.anchor)
        .await?;
    Ok(position)
}

#[tauri::command]
pub async fn get_learning_asset_split_content(
    injector: State<'_, Arc<Injector>>,
    dto: LearningAssetSplitIdDto,
) -> Result<String, ApiError> {
    let scope = injector.start_scope();
    let content = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .get_split_content(dto.into())
        .await?;
    Ok(content.into())
}

#[tauri::command]
pub async fn get_pdf_bytes(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<PdfBytesDto, ApiError> {
    let scope = injector.start_scope();
    let bytes = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .get_pdf_bytes(learning_asset_id)
        .await?;
    Ok(PdfBytesDto {
        bytes_base64: general_purpose::STANDARD.encode(bytes),
    })
}

#[tauri::command]
pub async fn get_pdf_highlights(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<PdfHighlightsDto, ApiError> {
    let scope = injector.start_scope();
    let highlights_json = scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .get_pdf_highlights(learning_asset_id)
        .await?;
    Ok(PdfHighlightsDto { highlights_json })
}

#[tauri::command]
pub async fn update_pdf_highlights(
    injector: State<'_, Arc<Injector>>,
    dto: UpdatePdfHighlightsDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn PdfHighlightsService>()
        .await
        .save(
            dto.learning_asset_id,
            dto.highlights_json,
            dto.previous_highlights_json,
        )
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn update_read_point(
    injector: State<'_, Arc<Injector>>,
    dto: UpdateReadPointDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn LearningAssetRepository>()
        .await
        .update_read_point(dto.learning_asset_id, dto.read_point)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn get_learning_asset_marks(
    injector: State<'_, Arc<Injector>>,
    learning_asset_id: Uuid,
) -> Result<Vec<LearningAssetMarkResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let marks = scope
        .resolve::<dyn LearningAssetMarkRepository>()
        .await
        .get_all(learning_asset_id)
        .await?;
    Ok(marks
        .into_iter()
        .map(LearningAssetMarkResponseDto::from)
        .collect())
}

#[tauri::command]
pub async fn set_learning_asset_mark(
    injector: State<'_, Arc<Injector>>,
    dto: SetLearningAssetMarkRequestDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn LearningAssetMarkRepository>()
        .await
        .set(LearningAssetMark {
            learning_asset_id: dto.learning_asset_id,
            slot: dto.slot,
            anchor: dto.anchor,
        })
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn clear_learning_asset_mark(
    injector: State<'_, Arc<Injector>>,
    dto: ClearLearningAssetMarkRequestDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn LearningAssetMarkRepository>()
        .await
        .clear(dto.learning_asset_id, dto.slot)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn update_extract(
    injector: State<'_, Arc<Injector>>,
    dto: UpdateExtractDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementContentService>()
        .await
        .update_extract(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn update_interval_multiplier(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    interval_multiplier: f32,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    match element_id {
        ElementId::LearningAsset(id) => {
            scope
                .resolve::<dyn LearningAssetRepository>()
                .await
                .update_interval_multiplier(id, interval_multiplier)
                .await?;
        }
        ElementId::Extract(id) => {
            scope
                .resolve::<dyn ExtractRepository>()
                .await
                .update_interval_multiplier(id, interval_multiplier)
                .await?;
        }
        _ => {
            return Err(ApiError::new(
                "interval_multiplier is only valid for learning_assets and extracts".to_string(),
            ));
        }
    }
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn update_card(
    injector: State<'_, Arc<Injector>>,
    dto: UpdateCardDto,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn ElementContentService>()
        .await
        .update_card(dto)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn set_card_type(
    injector: State<'_, Arc<Injector>>,
    dto: SetCardTypeDto,
) -> Result<CardContent, ApiError> {
    let scope = injector.start_write_scope().await?;
    let content = scope
        .resolve::<dyn ElementContentService>()
        .await
        .set_card_type(dto)
        .await?;
    scope.save_changes().await?;
    Ok(content)
}

#[tauri::command]
pub async fn update_element_tags(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    tags: Vec<String>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn MetaRepository>()
        .await
        .update_tags(element_id, tags)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn search_tags(
    injector: State<'_, Arc<Injector>>,
    query: String,
    limit: u32,
) -> Result<Vec<String>, ApiError> {
    let scope = injector.start_scope();
    let names = scope
        .resolve::<dyn MetaRepository>()
        .await
        .search_tags(&query, limit)
        .await?;
    Ok(names)
}

#[tauri::command]
pub async fn add_tag_bulk(
    injector: State<'_, Arc<Injector>>,
    element_ids: Vec<ElementId>,
    tags: Vec<String>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    let meta_repository = scope.resolve::<dyn MetaRepository>().await;
    for element_id in element_ids {
        meta_repository.add_tags(element_id, tags.clone()).await?;
    }
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn remove_tag_bulk(
    injector: State<'_, Arc<Injector>>,
    element_ids: Vec<ElementId>,
    tags: Vec<String>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    let meta_repository = scope.resolve::<dyn MetaRepository>().await;
    for element_id in element_ids {
        meta_repository
            .remove_tags(element_id, tags.clone())
            .await?;
    }
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn set_derived_from(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    derived_from: Option<ElementId>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn MetaRepository>()
        .await
        .set_derived_from(element_id, derived_from)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn move_element(
    injector: State<'_, Arc<Injector>>,
    dto: MoveElementRequestDto,
) -> Result<MoveElementResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let moved = scope
        .resolve::<dyn ElementMoveService>()
        .await
        .move_element(dto)
        .await?;
    scope.save_changes().await?;
    Ok(moved)
}

#[tauri::command]
pub async fn move_elements_bulk(
    injector: State<'_, Arc<Injector>>,
    dto: MoveElementsBulkRequestDto,
) -> Result<MoveElementsBulkResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let moved = scope
        .resolve::<dyn ElementMoveService>()
        .await
        .move_many(&dto.element_ids, dto.target_id)
        .await?;
    scope.save_changes().await?;
    Ok(moved)
}

#[tauri::command]
pub async fn get_element_by_id(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<AnyElementDto, ApiError> {
    let scope = injector.start_scope();
    let mut dto: AnyElementDto = match element_id {
        ElementId::Folder(_) => scope
            .resolve::<dyn FolderRepository>()
            .await
            .get_by_id(element_id.id())
            .await?
            .into(),
        ElementId::LearningAsset(_) => scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .get_by_id(element_id.id())
            .await?
            .into(),
        ElementId::Extract(_) => scope
            .resolve::<dyn ExtractRepository>()
            .await
            .get_by_id(element_id.id())
            .await?
            .into(),
        ElementId::Card(_) => scope
            .resolve::<dyn CardRepository>()
            .await
            .get_by_id(element_id.id())
            .await?
            .into(),
    };

    let tags = scope
        .resolve::<dyn MetaRepository>()
        .await
        .get_tags(element_id)
        .await?
        .into_iter()
        .map(TagResponseDto::from)
        .collect();

    dto.meta_mut().tags = tags;

    Ok(dto)
}

/// The element's meta without its content, or `None` when it no longer exists.
#[tauri::command]
pub async fn get_element_meta(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<Option<MetaResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let repository = scope.resolve::<dyn MetaRepository>().await;
    if !repository.exists(element_id).await? {
        return Ok(None);
    }
    let mut meta = MetaResponseDto::from(repository.get_by_id(element_id.id()).await?);
    meta.tags = repository
        .get_tags(element_id)
        .await?
        .into_iter()
        .map(TagResponseDto::from)
        .collect();
    Ok(Some(meta))
}

#[tauri::command]
pub async fn get_element_details(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<ElementDetailsResponseDto, ApiError> {
    let scope = injector.start_scope();
    let details = scope
        .resolve::<dyn ElementDetailsService>()
        .await
        .get_element_details(element_id)
        .await?;
    Ok(details.into())
}

#[tauri::command]
pub async fn set_element_priority_by_position(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    position: i64,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn PriorityService>()
        .await
        .set_priority_by_position(element_id, position)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn get_priority_neighbors(
    injector: State<'_, Arc<Injector>>,
    element_id: Option<ElementId>,
    position: i64,
) -> Result<PriorityNeighborsResponseDto, ApiError> {
    let scope = injector.start_scope();
    let neighbors = scope
        .resolve::<dyn PriorityService>()
        .await
        .get_neighbors_at_position(element_id, position)
        .await?;
    Ok(neighbors.into())
}

#[tauri::command]
pub async fn get_priority_queue_size(injector: State<'_, Arc<Injector>>) -> Result<i64, ApiError> {
    let scope = injector.start_scope();
    let size = scope
        .resolve::<dyn PriorityService>()
        .await
        .get_queue_size()
        .await?;
    Ok(size)
}

#[tauri::command]
pub async fn get_priority_position_for_new_element(
    injector: State<'_, Arc<Injector>>,
    parent: Option<ElementId>,
) -> Result<NewElementPriorityResponseDto, ApiError> {
    let scope = injector.start_scope();
    let profile = scope
        .resolve::<dyn ProfileResolutionService>()
        .await
        .resolve_profile(parent)
        .await?;
    let priority_service = scope.resolve::<dyn PriorityService>().await;
    let position = priority_service
        .get_position_for_new_element(parent, profile.priority_inheritance_policy)
        .await?;
    let total = priority_service.get_queue_size().await? + 1;
    Ok(NewElementPriorityResponseDto { position, total })
}

/// Where a position or percentile the user picks is in the queue, without moving anything.
#[tauri::command]
pub async fn resolve_priority(
    injector: State<'_, Arc<Injector>>,
    dto: ResolvePriorityRequestDto,
) -> Result<ResolvedPriorityResponseDto, ApiError> {
    let scope = injector.start_scope();
    let info = scope
        .resolve::<dyn PriorityService>()
        .await
        .resolve_priority(dto.element_id, dto.target)
        .await?;
    Ok(info.into())
}

/// Where a bulk priority change would put the elements, for its preview.
#[tauri::command]
pub async fn preview_element_priorities(
    injector: State<'_, Arc<Injector>>,
    dto: PreviewElementPrioritiesRequestDto,
) -> Result<PriorityPlanResponseDto, ApiError> {
    let scope = injector.start_scope();
    let plan = scope
        .resolve::<dyn PriorityService>()
        .await
        .plan_priorities(&dto.element_ids, dto.change)
        .await?;
    Ok(PriorityPlanResponseDto::new(plan, dto.listed_at_each_end))
}

/// Runs a bulk priority change and returns the elements' old positions, for `set_element_priorities` to undo it.
#[tauri::command]
pub async fn change_element_priorities(
    injector: State<'_, Arc<Injector>>,
    dto: ChangeElementPrioritiesRequestDto,
) -> Result<Vec<PriorityPlacementDto>, ApiError> {
    let scope = injector.start_write_scope().await?;
    let previous = scope
        .resolve::<dyn PriorityService>()
        .await
        .change_priorities(&dto.element_ids, dto.change)
        .await?;
    scope.save_changes().await?;
    Ok(previous.into_iter().map(Into::into).collect())
}

/// Moves many elements at once, each to the position it asks for, and returns their old ones.
#[tauri::command]
pub async fn set_element_priorities(
    injector: State<'_, Arc<Injector>>,
    dto: SetElementPrioritiesRequestDto,
) -> Result<Vec<PriorityPlacementDto>, ApiError> {
    let placements: Vec<_> = dto.placements.into_iter().map(Into::into).collect();
    let scope = injector.start_write_scope().await?;
    let previous = scope
        .resolve::<dyn PriorityService>()
        .await
        .set_priorities_by_position(&placements)
        .await?;
    scope.save_changes().await?;
    Ok(previous.into_iter().map(Into::into).collect())
}
