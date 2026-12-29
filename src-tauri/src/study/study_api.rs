use std::num::NonZeroU32;
use std::sync::Arc;

use tauri::State;
use uuid::Uuid;

use chrono::{DateTime, Utc};

use crate::common::api_error::ApiError;
use crate::elements::value_objects::element_id::ElementId;
use crate::infrastructure::extensions::unit_of_work::UnitOfWorkExt;
use crate::infrastructure::extensions::write_scope::WriteScopeExt;
use crate::local_configurations::repositories::local_configuration_repository::LocalConfigurationRepositoryExt;
use crate::local_configurations::repositories::synced_configuration_repository::SyncedConfigurationRepository;
use crate::study::dto::card_review_request_dto::CardReviewRequestDto;
use crate::study::dto::card_review_response_dto::CardReviewResponseDto;
use crate::study::dto::card_scheduling_dto::CardSchedulingDto;
use crate::study::dto::due_element_dto::DueElementDto;
use crate::study::dto::due_elements_request_dto::DueElementsRequestDto;
use crate::study::dto::due_spread_dto::{
    DueSpreadPlanResponseDto, PreviewDueSpreadRequestDto, SpreadDueDatesRequestDto, SpreadDueDto,
    UndoDueSpreadRequestDto,
};
use crate::study::dto::learning_asset_review_dto::LearningAssetReviewResponseDto;
use crate::study::dto::registered_card_review_response_dto::RegisteredCardReviewResponseDto;
use crate::study::repositories::card_review_repository::CardReviewRepository;
use crate::study::repositories::learning_asset_deferral_repository::LearningAssetDeferralRepository;
use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
use crate::study::services::card_grading_service::CardGradingService;
use crate::study::services::due_elements_service::DueElementsService;
use crate::study::services::due_spreading_service::DueSpreadingService;
use crate::study::services::element_status_service::ElementStatusService;
use crate::study::services::learning_asset_scheduling_service::{
    LearningAssetSchedulingError, LearningAssetSchedulingService,
};
use crate::study::value_objects::due_element::DueElement;
use crate::study::value_objects::element_status::ElementStatus;
use crate::study::value_objects::fuzz_factor_configuration::{
    FUZZ_FACTOR_CONFIGURATION_NAME, FuzzFactorConfiguration,
};
use crate::study::value_objects::rating::Rating;
use crate::study::value_objects::reading_mix_configuration::{
    READING_MIX_CONFIGURATION_NAME, ReadingMixConfiguration,
};
use injector::injector::Injector;

#[tauri::command]
pub async fn get_card_review(
    injector: State<'_, Arc<Injector>>,
    card_id: Uuid,
) -> Result<Option<CardReviewResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn CardReviewRepository>()
        .await
        .get_by_card_id(card_id)
        .await?;
    Ok(result.map(|review| review.into()))
}

#[tauri::command]
pub async fn get_learning_asset_review(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<Option<LearningAssetReviewResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn LearningAssetReviewRepository>()
        .await
        .get_by_element_id(element_id.id())
        .await?;
    Ok(result.map(|review| review.into()))
}

#[tauri::command]
pub async fn get_due_elements(
    injector: State<'_, Arc<Injector>>,
    request: DueElementsRequestDto,
) -> Result<Vec<DueElementDto>, ApiError> {
    let due_elements = load_due_elements(&injector, request).await?;
    Ok(due_elements.into_iter().map(Into::into).collect())
}

/// How many elements `get_due_elements` returns.
#[tauri::command]
pub async fn count_due_elements(
    injector: State<'_, Arc<Injector>>,
    request: DueElementsRequestDto,
) -> Result<usize, ApiError> {
    Ok(load_due_elements(&injector, request).await?.len())
}

async fn load_due_elements(
    injector: &Injector,
    request: DueElementsRequestDto,
) -> Result<Vec<DueElement>, ApiError> {
    // A plain scope: the scan is long and only rarely writes, so it doesn't hold the write lock.
    let scope = injector.start_scope();
    let due_elements = scope
        .resolve::<dyn DueElementsService>()
        .await
        .get_due_elements(request.study_scope.map(Into::into), request.days_ahead)
        .await?;
    // Keeps a default profile created on the way, so later calls cap against the same one.
    scope.save_changes().await?;
    Ok(due_elements)
}

/// Records the deferral on every device, so today's queue puts the element last after a restart.
#[tauri::command]
pub async fn defer_learning_asset(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn LearningAssetDeferralRepository>()
        .await
        .record_deferral(element_id.id(), Utc::now())
        .await?;
    scope.save_changes().await?;
    Ok(())
}

/// Persists a review the frontend scheduled with ts-fsrs. Scheduling itself
/// lives on the frontend, which owns the full FSRS scheduler.
#[tauri::command]
pub async fn register_card_review(
    injector: State<'_, Arc<Injector>>,
    review: CardReviewRequestDto,
    rating: Rating,
    duration_ms: Option<u32>,
) -> Result<RegisteredCardReviewResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let result = scope
        .resolve::<dyn CardGradingService>()
        .await
        .register_review(review.into(), rating, duration_ms)
        .await?;
    scope.save_changes().await?;
    Ok(result.into())
}

/// The current review state and effective study profile for a card, which is
/// everything the frontend needs to schedule it.
#[tauri::command]
pub async fn get_card_scheduling(
    injector: State<'_, Arc<Injector>>,
    card_id: Uuid,
) -> Result<CardSchedulingDto, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn CardGradingService>()
        .await
        .scheduling_inputs(card_id)
        .await?;
    Ok(result.into())
}

#[tauri::command]
pub async fn next_learning_asset(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    duration_ms: Option<u32>,
) -> Result<LearningAssetReviewResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let result = scope
        .resolve::<dyn LearningAssetSchedulingService>()
        .await
        .next(element_id, duration_ms)
        .await?;
    scope.save_changes().await?;
    Ok(result.into())
}

#[tauri::command]
pub async fn preview_next_learning_asset(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<DateTime<Utc>, ApiError> {
    let scope = injector.start_scope();
    let result = scope
        .resolve::<dyn LearningAssetSchedulingService>()
        .await
        .preview_next(element_id)
        .await?;
    Ok(result)
}

#[tauri::command]
pub async fn finish_learning_asset(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    duration_ms: Option<u32>,
) -> Result<LearningAssetReviewResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let result = scope
        .resolve::<dyn LearningAssetSchedulingService>()
        .await
        .finish(element_id, duration_ms)
        .await?;
    scope.save_changes().await?;
    Ok(result.into())
}

#[tauri::command]
pub async fn get_fuzz_factor(injector: State<'_, Arc<Injector>>) -> Result<u8, ApiError> {
    let scope = injector.start_scope();
    let configuration = scope
        .resolve::<dyn SyncedConfigurationRepository>()
        .await
        .get_by_name::<FuzzFactorConfiguration>(FUZZ_FACTOR_CONFIGURATION_NAME)
        .await?
        .unwrap_or_default();
    Ok(configuration.fuzz_factor)
}

#[tauri::command]
pub async fn set_fuzz_factor(
    injector: State<'_, Arc<Injector>>,
    fuzz_factor: u8,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn SyncedConfigurationRepository>()
        .await
        .set_by_name(
            FUZZ_FACTOR_CONFIGURATION_NAME,
            &FuzzFactorConfiguration { fuzz_factor },
        )
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn get_cards_per_reading(
    injector: State<'_, Arc<Injector>>,
) -> Result<Option<NonZeroU32>, ApiError> {
    let scope = injector.start_scope();
    let configuration = scope
        .resolve::<dyn SyncedConfigurationRepository>()
        .await
        .get_by_name::<ReadingMixConfiguration>(READING_MIX_CONFIGURATION_NAME)
        .await?
        .unwrap_or_default();
    Ok(configuration.cards_per_reading)
}

#[tauri::command]
pub async fn set_cards_per_reading(
    injector: State<'_, Arc<Injector>>,
    cards_per_reading: Option<NonZeroU32>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn SyncedConfigurationRepository>()
        .await
        .set_by_name(
            READING_MIX_CONFIGURATION_NAME,
            &ReadingMixConfiguration { cards_per_reading },
        )
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn unfinish_learning_asset(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
) -> Result<LearningAssetReviewResponseDto, ApiError> {
    let scope = injector.start_write_scope().await?;
    let result = scope
        .resolve::<dyn LearningAssetSchedulingService>()
        .await
        .unfinish(element_id)
        .await?;
    scope.save_changes().await?;
    Ok(result.into())
}

#[tauri::command]
pub async fn set_elements_status(
    injector: State<'_, Arc<Injector>>,
    element_ids: Vec<ElementId>,
    status: ElementStatus,
) -> Result<usize, ApiError> {
    let scope = injector.start_write_scope().await?;
    let applied = scope
        .resolve::<dyn ElementStatusService>()
        .await
        .set_status_many(element_ids, status)
        .await?;
    scope.save_changes().await?;
    Ok(applied)
}

#[tauri::command]
pub async fn set_element_due(
    injector: State<'_, Arc<Injector>>,
    element_id: ElementId,
    due: DateTime<Utc>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    match element_id {
        ElementId::Card(card_id) => {
            scope
                .resolve::<dyn CardGradingService>()
                .await
                .set_due(card_id, due)
                .await?;
        }
        _ => match scope
            .resolve::<dyn LearningAssetSchedulingService>()
            .await
            .set_due(element_id, due)
            .await
        {
            Ok(_) | Err(LearningAssetSchedulingError::NotSchedulable) => {}
            Err(err) => return Err(err.into()),
        },
    }
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn set_element_due_bulk(
    injector: State<'_, Arc<Injector>>,
    element_ids: Vec<ElementId>,
    due: DateTime<Utc>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;
    let card_service = scope.resolve::<dyn CardGradingService>().await;
    let learning_asset_service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

    for element_id in element_ids {
        match element_id {
            ElementId::Card(card_id) => {
                card_service.set_due(card_id, due).await?;
            }
            _ => match learning_asset_service.set_due(element_id, due).await {
                Ok(_) | Err(LearningAssetSchedulingError::NotSchedulable) => {}
                Err(err) => return Err(err.into()),
            },
        }
    }

    scope.save_changes().await?;
    Ok(())
}

/// How a spread of due dates would turn out, for its preview.
#[tauri::command]
pub async fn preview_due_spread(
    injector: State<'_, Arc<Injector>>,
    dto: PreviewDueSpreadRequestDto,
) -> Result<DueSpreadPlanResponseDto, ApiError> {
    let scope = injector.start_scope();
    let plan = scope
        .resolve::<dyn DueSpreadingService>()
        .await
        .plan(&dto.element_ids, dto.days)
        .await?;
    Ok(plan.into())
}

/// Spreads due dates over some days and returns what it changed, for `undo_due_spread`.
#[tauri::command]
pub async fn spread_due_dates(
    injector: State<'_, Arc<Injector>>,
    dto: SpreadDueDatesRequestDto,
) -> Result<Vec<SpreadDueDto>, ApiError> {
    let scope = injector.start_write_scope().await?;
    let spread_dues = scope
        .resolve::<dyn DueSpreadingService>()
        .await
        .spread(&dto.element_ids, dto.first_day, dto.days)
        .await?;
    scope.save_changes().await?;
    Ok(spread_dues.into_iter().map(Into::into).collect())
}

/// Gives back the due dates from before a spread, but for elements changed since.
#[tauri::command]
pub async fn undo_due_spread(
    injector: State<'_, Arc<Injector>>,
    dto: UndoDueSpreadRequestDto,
) -> Result<(), ApiError> {
    let spread_dues: Vec<_> = dto.spread_dues.into_iter().map(Into::into).collect();
    let scope = injector.start_write_scope().await?;
    scope
        .resolve::<dyn DueSpreadingService>()
        .await
        .undo_spread(&spread_dues)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn reset_repetitions_bulk(
    injector: State<'_, Arc<Injector>>,
    element_ids: Vec<ElementId>,
) -> Result<(), ApiError> {
    let scope = injector.start_write_scope().await?;

    let card_ids = element_ids
        .into_iter()
        .filter_map(|id| match id {
            ElementId::Card(uuid) => Some(uuid),
            _ => None,
        })
        .collect();
    scope
        .resolve::<dyn CardGradingService>()
        .await
        .reset(card_ids)
        .await?;

    scope.save_changes().await?;
    Ok(())
}
