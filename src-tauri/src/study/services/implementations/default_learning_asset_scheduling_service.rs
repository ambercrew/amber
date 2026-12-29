#[cfg(test)]
use crate::elements::value_objects::reading_position::ReadingPosition;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::event_manager::EventManager;
use crate::common::utils::day_boundary::{due_in_days, local_date, start_of_today_utc, today};
use crate::elements::repositories::extract_repository::ExtractRepository;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::priority_service::PriorityService;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::entities::learning_asset_review::LearningAssetReview;
use crate::study::entities::learning_asset_review_log::LearningAssetReviewLog;
use crate::study::events::element_due_changed_event::emit_element_due_changed;
use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
use crate::study::services::learning_asset_scheduling_service::{
    LearningAssetSchedulingError, LearningAssetSchedulingService,
};
use crate::study::services::profile_resolution_service::ProfileResolutionService;
use crate::study::value_objects::learning_asset_action::LearningAssetAction;

#[derive(ScopeInjectable)]
pub struct DefaultLearningAssetSchedulingService {
    learning_asset_review_repository: Arc<dyn LearningAssetReviewRepository>,
    learning_asset_review_log_repository: Arc<dyn LearningAssetReviewLogRepository>,
    profile_resolution_service: Arc<dyn ProfileResolutionService>,
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
    extract_repository: Arc<dyn ExtractRepository>,
    meta_repository: Arc<dyn MetaRepository>,
    priority_service: Arc<dyn PriorityService>,
    event_manager: Arc<dyn EventManager>,
}

#[async_trait]
impl LearningAssetSchedulingService for DefaultLearningAssetSchedulingService {
    async fn next(
        &self,
        element_id: ElementId,
        duration_ms: Option<u32>,
    ) -> Result<LearningAssetReview, LearningAssetSchedulingError> {
        let existing = self
            .learning_asset_review_repository
            .get_by_element_id(element_id.id())
            .await?;
        let interval = self.compute_next_interval(element_id, &existing).await?;

        let now = Utc::now();
        let review = LearningAssetReview {
            element_id,
            due: due_in_days(interval),
            interval_days: interval,
            last_reviewed: Some(now),
            finished_at: existing.and_then(|review| review.finished_at),
        };

        self.learning_asset_review_repository
            .upsert(&review)
            .await?;
        self.append_log(element_id, now, LearningAssetAction::Next, duration_ms)
            .await?;

        Ok(review)
    }

    async fn preview_next(
        &self,
        element_id: ElementId,
    ) -> Result<DateTime<Utc>, LearningAssetSchedulingError> {
        let existing = self
            .learning_asset_review_repository
            .get_by_element_id(element_id.id())
            .await?;
        let interval = self.compute_next_interval(element_id, &existing).await?;

        Ok(due_in_days(interval))
    }

    async fn finish(
        &self,
        element_id: ElementId,
        duration_ms: Option<u32>,
    ) -> Result<LearningAssetReview, LearningAssetSchedulingError> {
        let now = Utc::now();
        let existing = self
            .learning_asset_review_repository
            .get_by_element_id(element_id.id())
            .await?;

        let review = match existing {
            Some(review) => LearningAssetReview {
                finished_at: Some(now),
                ..review
            },
            None => LearningAssetReview {
                element_id,
                due: now,
                interval_days: 0.0,
                last_reviewed: None,
                finished_at: Some(now),
            },
        };

        self.learning_asset_review_repository
            .upsert(&review)
            .await?;
        // Finished and suspended are exclusive (`ElementStatus`), whichever path finishes the element.
        self.meta_repository
            .set_suspended(element_id, false)
            .await?;
        self.append_log(element_id, now, LearningAssetAction::Finish, duration_ms)
            .await?;
        emit_element_due_changed(&self.event_manager).await;

        Ok(review)
    }

    async fn unfinish(
        &self,
        element_id: ElementId,
    ) -> Result<LearningAssetReview, LearningAssetSchedulingError> {
        let existing = self
            .learning_asset_review_repository
            .get_by_element_id(element_id.id())
            .await?
            .ok_or(LearningAssetSchedulingError::NeverReviewed)?;

        let review = LearningAssetReview {
            finished_at: None,
            due: start_of_today_utc(),
            ..existing
        };

        self.learning_asset_review_repository
            .upsert(&review)
            .await?;
        emit_element_due_changed(&self.event_manager).await;

        Ok(review)
    }

    async fn set_due(
        &self,
        element_id: ElementId,
        due: DateTime<Utc>,
    ) -> Result<LearningAssetReview, LearningAssetSchedulingError> {
        if !matches!(
            element_id,
            ElementId::LearningAsset(_) | ElementId::Extract(_)
        ) {
            return Err(LearningAssetSchedulingError::NotSchedulable);
        }

        let existing = self
            .learning_asset_review_repository
            .get_by_element_id(element_id.id())
            .await?;

        let review = match existing {
            Some(review) => LearningAssetReview {
                due,
                finished_at: None,
                ..review
            },
            None => LearningAssetReview {
                element_id,
                due,
                interval_days: 0.0,
                last_reviewed: None,
                finished_at: None,
            },
        };

        self.learning_asset_review_repository
            .upsert(&review)
            .await?;
        emit_element_due_changed(&self.event_manager).await;

        Ok(review)
    }
}

impl DefaultLearningAssetSchedulingService {
    async fn compute_next_interval(
        &self,
        element_id: ElementId,
        existing: &Option<LearningAssetReview>,
    ) -> Result<f32, LearningAssetSchedulingError> {
        let schedule = self
            .profile_resolution_service
            .resolve_profile(Some(element_id))
            .await?
            .reading_schedule(element_id);

        Ok(match existing {
            Some(review) if review.interval_days > 0.0 => {
                let multiplier = self.interval_multiplier_for(element_id).await?;
                let spacing = self.spacing_so_far(review).await?;
                // Read early, it grows by the days that really passed, but isn't cut short for it.
                (spacing * multiplier).max(review.interval_days * multiplier.min(1.0))
            }
            _ => schedule.initial_interval_days,
        }
        .max(schedule.min_interval_days))
    }

    /// The days the next interval grows from: those since the last read when that's sooner than the interval,
    /// else the interval and the days late, of which none count at the top priority and all at the lowest,
    /// so reading there's no time for spaces itself out while important reading keeps its pace.
    async fn spacing_so_far(
        &self,
        review: &LearningAssetReview,
    ) -> Result<f32, LearningAssetSchedulingError> {
        let today = today();
        // From the last read, as the due date may have been moved. Whole days, as a 1.2-day interval is due after 1.
        let days_since_read = review
            .last_reviewed
            .map(|read| (today - local_date(read)).num_days() as f32);
        if let Some(days) = days_since_read
            && days < review.interval_days.floor()
        {
            return Ok(days);
        }

        // A due date moved earlier makes it late sooner, but no more days count than have passed.
        let days_late = ((today - local_date(review.due)).num_days() as f32)
            .min(days_since_read.map_or(f32::INFINITY, |days| days - review.interval_days));
        if days_late <= 0.0 {
            return Ok(review.interval_days);
        }
        let priority = self
            .priority_service
            .get_priority_info(review.element_id)
            .await?;
        Ok(review.interval_days + days_late * (priority.percentile / 100.0) as f32)
    }

    async fn interval_multiplier_for(
        &self,
        element_id: ElementId,
    ) -> Result<f32, LearningAssetSchedulingError> {
        Ok(match element_id {
            ElementId::LearningAsset(id) => {
                self.learning_asset_repository
                    .get_by_id(id)
                    .await?
                    .interval_multiplier
            }
            ElementId::Extract(id) => {
                self.extract_repository
                    .get_by_id(id)
                    .await?
                    .interval_multiplier
            }
            _ => unreachable!(
                "learning_asset scheduling only applies to learning_assets and extracts"
            ),
        })
    }

    async fn append_log(
        &self,
        element_id: ElementId,
        reviewed_at: chrono::DateTime<Utc>,
        action: LearningAssetAction,
        duration_ms: Option<u32>,
    ) -> Result<(), LearningAssetSchedulingError> {
        self.learning_asset_review_log_repository
            .create(&LearningAssetReviewLog {
                id: Uuid::new_v4(),
                element_id: Some(element_id.id()),
                reviewed_at,
                action,
                duration_ms,
            })
            .await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
    use crate::elements::value_objects::name_source::NameSource;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::{
        elements::{
            entities::learning_asset::LearningAsset,
            repositories::{
                extract_repository::ExtractRepository,
                learning_asset_repository::LearningAssetRepository,
                meta_repository::MetaRepository,
            },
            value_objects::{learning_asset_content::LearningAssetContent, meta::Meta},
        },
        infrastructure::repositories::sqlite::{
            sqlite_extract_repository::SqliteExtractRepository,
            sqlite_learning_asset_repository::SqliteLearningAssetRepository,
            sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository,
            sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository,
            sqlite_meta_repository::SqliteMetaRepository,
            sqlite_study_profile_repository::SqliteStudyProfileRepository,
        },
        study::repositories::study_profile_repository::StudyProfileRepository,
        study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService,
        test_utils::create_test_injector,
    };

    use super::*;
    use crate::common::utils::day_boundary::start_of_day_utc;
    use chrono::Duration;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn LearningAssetReviewRepository,
            SqliteLearningAssetReviewRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetReviewLogRepository,
            SqliteLearningAssetReviewLogRepository
        );
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(
            injector,
            dyn ProfileResolutionService,
            DefaultProfileResolutionService
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn LearningAssetSchedulingService,
            DefaultLearningAssetSchedulingService
        );
        injector
    }

    async fn create_test_learning_asset(
        scope: &injector::injector_scope::InjectorScope<'_>,
    ) -> ElementId {
        create_test_learning_asset_with_interval_multiplier(scope, 1.2).await
    }

    async fn create_test_learning_asset_with_interval_multiplier(
        scope: &injector::injector_scope::InjectorScope<'_>,
        interval_multiplier: f32,
    ) -> ElementId {
        create_test_learning_asset_at(scope, interval_multiplier, FractionalIndex::default()).await
    }

    async fn create_test_learning_asset_at(
        scope: &injector::injector_scope::InjectorScope<'_>,
        interval_multiplier: f32,
        priority: FractionalIndex,
    ) -> ElementId {
        let learning_asset_repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let element_id = ElementId::LearningAsset(Uuid::new_v4());
        learning_asset_repo
            .create(
                LearningAsset {
                    r#type: Default::default(),
                    interval_multiplier,
                    meta: Meta {
                        element_id,
                        name: "test".into(),
                        name_source: NameSource::Manual,
                        suspended: false,
                        parent: None,
                        position: FractionalIndex::default(),
                        priority,
                        study_profile_id: None,
                        bibliographical_source_id: None,
                        derived_from: None,
                        created_at: Utc::now(),
                        modified_at: Utc::now(),
                    },
                    read_point: ReadingPosition::default(),
                },
                LearningAssetContent::Extracted(Vec::new()),
            )
            .await
            .unwrap();
        element_id
    }

    #[tokio::test]
    async fn next_first_pass_uses_profile_initial_interval() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

        // Act

        let review = service.next(element_id, None).await.unwrap();

        // Assert

        assert_eq!(1.0, review.interval_days);
    }

    #[tokio::test]
    async fn next_second_pass_multiplies_interval_by_interval_multiplier() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let first = service.next(element_id, None).await.unwrap();
        set_read(&scope, &first, 1, 0).await;

        // Act

        let review = service.next(element_id, None).await.unwrap();

        // Assert

        assert_eq!(1.2, review.interval_days);
    }

    #[tokio::test]
    async fn next_second_pass_uses_learning_assets_own_interval_multiplier_not_profiles() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset_with_interval_multiplier(&scope, 1.5).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let first = service.next(element_id, None).await.unwrap();
        set_read(&scope, &first, 1, 0).await;

        // Act

        let review = service.next(element_id, None).await.unwrap();

        // Assert

        assert_eq!(1.5, review.interval_days);
    }

    /// Assets at the top, middle and bottom priority with a 10-day interval, due `days_ago`.
    async fn create_assets_due(
        scope: &injector::injector_scope::InjectorScope<'_>,
        days_ago: i64,
    ) -> Vec<ElementId> {
        let review_repository = scope.resolve::<dyn LearningAssetReviewRepository>().await;
        let today = today();
        let mut priority = FractionalIndex::default();
        let mut ids = Vec::new();
        for _ in 0..3 {
            let element_id = create_test_learning_asset_at(scope, 1.2, priority.clone()).await;
            review_repository
                .upsert(&LearningAssetReview {
                    element_id,
                    due: start_of_day_utc(today - Duration::days(days_ago)),
                    interval_days: 10.0,
                    last_reviewed: Some(Utc::now() - Duration::days(days_ago + 10)),
                    finished_at: None,
                })
                .await
                .unwrap();
            priority = FractionalIndex::new_after(&priority);
            ids.push(element_id);
        }
        ids
    }

    /// Makes `review`'s element last read `read_days_ago` and due `due_days_ago`.
    async fn set_read(
        scope: &injector::injector_scope::InjectorScope<'_>,
        review: &LearningAssetReview,
        read_days_ago: i64,
        due_days_ago: i64,
    ) {
        let day = |days_ago| start_of_day_utc(local_date(Utc::now()) - Duration::days(days_ago));
        scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .upsert(&LearningAssetReview {
                due: day(due_days_ago),
                last_reviewed: Some(day(read_days_ago)),
                ..review.clone()
            })
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn next_moved_due_date_grows_by_the_days_since_the_last_read() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let id = create_assets_due(&scope, 0).await[0];
        let review = scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .get_by_element_id(id.id())
            .await
            .unwrap()
            .unwrap();

        // Act

        // Postponed and read before its new date, then moved to the day after it was read.
        let mut actual = Vec::new();
        for (read_days_ago, due_days_ago) in [(90, -10), (1, 0)] {
            set_read(&scope, &review, read_days_ago, due_days_ago).await;
            actual.push(service.next(id, None).await.unwrap().interval_days.round());
        }

        // Assert

        assert_eq!(vec![12.0, 10.0], actual);
    }

    #[tokio::test]
    async fn next_due_date_moved_earlier_counts_no_more_days_than_have_passed() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let lowest = *create_assets_due(&scope, 0).await.last().unwrap();
        let review = scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .get_by_element_id(lowest.id())
            .await
            .unwrap()
            .unwrap();

        // Act

        let mut actual = Vec::new();
        for (read_days_ago, due_days_ago) in [(10, 5), (12, 5)] {
            set_read(&scope, &review, read_days_ago, due_days_ago).await;
            let next = service.next(lowest, None).await.unwrap();
            actual.push((next.interval_days * 10.0).round());
        }

        // Assert

        assert_eq!(vec![120.0, 144.0], actual);
    }

    #[tokio::test]
    async fn next_fractional_interval_on_its_due_day_still_grows() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let first = service.next(id, None).await.unwrap();
        let review = LearningAssetReview {
            interval_days: 1.2,
            ..first
        };
        set_read(&scope, &review, 1, 0).await;

        // Act

        let interval = service.next(id, None).await.unwrap().interval_days;

        // Assert

        assert!((interval - 1.44).abs() < 1e-4, "{interval}");
    }

    #[tokio::test]
    async fn next_fractional_interval_is_due_from_the_start_of_the_day() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let first = service.next(id, None).await.unwrap();
        set_read(&scope, &first, 1, 0).await;

        // Act

        let review = service.next(id, None).await.unwrap();

        // Assert

        assert_eq!(1.2, review.interval_days);
        assert_eq!(start_of_day_utc(today() + Duration::days(1)), review.due);
    }

    #[tokio::test]
    async fn next_late_elements_count_lateness_by_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_assets_due(&scope, 30).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

        // Act

        let mut actual = Vec::new();
        for id in ids {
            actual.push(service.next(id, None).await.unwrap().interval_days.round());
        }

        // Assert

        assert_eq!(vec![12.0, 30.0, 48.0], actual);
    }

    #[tokio::test]
    async fn next_elements_on_time_or_early_grow_by_the_days_passed_whatever_their_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

        // Act

        let mut actual = Vec::new();
        for days_early in [0, 1, 7] {
            for id in create_assets_due(&scope, -days_early).await {
                let interval = service.next(id, None).await.unwrap().interval_days;
                actual.push((interval * 10.0).round() / 10.0);
            }
        }

        // Assert

        assert_eq!(
            vec![12.0, 12.0, 12.0, 10.8, 10.8, 10.8, 10.0, 10.0, 10.0],
            actual
        );
    }

    #[tokio::test]
    async fn preview_next_late_element_returns_the_due_date_next_sets() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let lowest = create_assets_due(&scope, 30).await[2];
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

        // Act

        let preview = service.preview_next(lowest).await.unwrap();

        // Assert

        assert_eq!(service.next(lowest, None).await.unwrap().due, preview);
    }

    #[tokio::test]
    async fn finish_preserves_due_and_interval() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let before = service.next(element_id, None).await.unwrap();

        // Act

        let after = service.finish(element_id, None).await.unwrap();

        // Assert

        assert!(after.finished_at.is_some());
        assert_eq!(before.due, after.due);
        assert_eq!(before.interval_days, after.interval_days);
    }

    #[tokio::test]
    async fn finish_suspended_element_unsuspends_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        meta_repository
            .set_suspended(element_id, true)
            .await
            .unwrap();
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

        // Act

        service.finish(element_id, None).await.unwrap();

        // Assert

        assert!(
            !meta_repository
                .get_by_id(element_id.id())
                .await
                .unwrap()
                .suspended
        );
    }

    #[tokio::test]
    async fn unfinish_finished_element_clears_finished_at_and_resets_due_to_today() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        service.next(element_id, None).await.unwrap();
        service.finish(element_id, None).await.unwrap();

        // Act

        let after = service.unfinish(element_id).await.unwrap();

        // Assert

        assert!(after.finished_at.is_none());
        assert_eq!(start_of_today_utc(), after.due);
    }

    #[tokio::test]
    async fn unfinish_never_reviewed_element_returns_never_reviewed_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;

        // Act

        let result = service.unfinish(element_id).await;

        // Assert

        assert!(matches!(
            result,
            Err(LearningAssetSchedulingError::NeverReviewed)
        ));
    }

    #[tokio::test]
    async fn set_due_existing_review_updates_due_without_changing_finished_or_interval() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let before = service.next(element_id, None).await.unwrap();
        let due = Utc::now() + Duration::days(10);

        // Act

        let after = service.set_due(element_id, due).await.unwrap();

        // Assert

        assert_eq!(due.timestamp(), after.due.timestamp());
        assert_eq!(before.interval_days, after.interval_days);
        assert_eq!(before.finished_at, after.finished_at);
        assert_eq!(
            before.last_reviewed.map(|t| t.timestamp()),
            after.last_reviewed.map(|t| t.timestamp())
        );
    }

    #[tokio::test]
    async fn set_due_finished_element_clears_finished_at() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        service.next(element_id, None).await.unwrap();
        service.finish(element_id, None).await.unwrap();
        let due = Utc::now() + Duration::days(3);

        // Act

        let after = service.set_due(element_id, due).await.unwrap();

        // Assert

        assert_eq!(due.timestamp(), after.due.timestamp());
        assert!(after.finished_at.is_none());
    }

    #[tokio::test]
    async fn set_due_never_reviewed_element_creates_a_review_with_the_given_due() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_test_learning_asset(&scope).await;
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let due = Utc::now() + Duration::days(5);

        // Act

        let after = service.set_due(element_id, due).await.unwrap();

        // Assert

        assert_eq!(due.timestamp(), after.due.timestamp());
        assert_eq!(0.0, after.interval_days);
        assert!(after.last_reviewed.is_none());
        assert!(after.finished_at.is_none());
    }

    #[tokio::test]
    async fn set_due_folder_returns_not_schedulable() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn LearningAssetSchedulingService>().await;
        let folder_id = ElementId::Folder(Uuid::new_v4());

        // Act

        let result = service.set_due(folder_id, Utc::now()).await;

        // Assert

        assert!(matches!(
            result,
            Err(LearningAssetSchedulingError::NotSchedulable)
        ));
    }
}
