use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Days, NaiveDate, Utc};
use injector_derive::ScopeInjectable;

use crate::common::utils::day_boundary::{start_of_day_utc, start_of_today_utc};
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::value_objects::element_id::ElementId;
use crate::study::repositories::card_review_repository::CardReviewRepository;
use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
use crate::study::services::card_grading_service::CardGradingService;
use crate::study::services::due_spreading_service::{
    DueSpreadPlan, DueSpreadingError, DueSpreadingService,
};
use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingService;
use crate::study::value_objects::spread_due::SpreadDue;

#[derive(ScopeInjectable)]
pub struct DefaultDueSpreadingService {
    meta_repository: Arc<dyn MetaRepository>,
    card_review_repository: Arc<dyn CardReviewRepository>,
    learning_asset_review_repository: Arc<dyn LearningAssetReviewRepository>,
    card_grading_service: Arc<dyn CardGradingService>,
    learning_asset_scheduling_service: Arc<dyn LearningAssetSchedulingService>,
}

#[async_trait]
impl DueSpreadingService for DefaultDueSpreadingService {
    async fn plan(
        &self,
        element_ids: &[ElementId],
        days: u32,
    ) -> Result<DueSpreadPlan, DueSpreadingError> {
        let count = self
            .meta_repository
            .filter_active_by_priority(element_ids)
            .await?
            .len();
        let days = days.max(1) as usize;
        Ok(DueSpreadPlan {
            count,
            skipped: element_ids.len().saturating_sub(count),
            least_per_day: count / days,
            most_per_day: count.div_ceil(days),
        })
    }

    async fn spread(
        &self,
        element_ids: &[ElementId],
        first_day: NaiveDate,
        days: u32,
    ) -> Result<Vec<SpreadDue>, DueSpreadingError> {
        let active = self
            .meta_repository
            .filter_active_by_priority(element_ids)
            .await?;
        let mut spread_dues = Vec::with_capacity(active.len());
        for (index, &element_id) in active.iter().enumerate() {
            // One never reviewed is due already, which today stands for.
            let previous = self
                .active_due(element_id)
                .await?
                .unwrap_or_else(start_of_today_utc);
            let due = start_of_day_utc(first_day + day_of(index, active.len(), days));
            spread_dues.push(SpreadDue {
                element_id,
                previous,
                spread: self.set_due(element_id, due).await?,
            });
        }
        Ok(spread_dues)
    }

    async fn undo_spread(&self, spread_dues: &[SpreadDue]) -> Result<(), DueSpreadingError> {
        for spread_due in spread_dues {
            if self.active_due(spread_due.element_id).await? == Some(spread_due.spread) {
                self.set_due(spread_due.element_id, spread_due.previous)
                    .await?;
            }
        }
        Ok(())
    }
}

impl DefaultDueSpreadingService {
    /// `None` when the element was never reviewed or is finished.
    async fn active_due(
        &self,
        element_id: ElementId,
    ) -> Result<Option<DateTime<Utc>>, DueSpreadingError> {
        let id = element_id.id();
        Ok(match element_id {
            ElementId::Card(_) => self
                .card_review_repository
                .get_by_card_id(id)
                .await?
                .map(|review| review.due),
            _ => self
                .learning_asset_review_repository
                .get_by_element_id(id)
                .await?
                .filter(|review| review.finished_at.is_none())
                .map(|review| review.due),
        })
    }

    /// Returns the due date as saved, since a card's can move to the start of its day.
    async fn set_due(
        &self,
        element_id: ElementId,
        due: DateTime<Utc>,
    ) -> Result<DateTime<Utc>, DueSpreadingError> {
        Ok(match element_id {
            ElementId::Card(card_id) => self.card_grading_service.set_due(card_id, due).await?.due,
            _ => {
                self.learning_asset_scheduling_service
                    .set_due(element_id, due)
                    .await?
                    .due
            }
        })
    }
}

/// How many days after the first the element at `index` of `count` is due, so no two days differ by more than one.
fn day_of(index: usize, count: usize, days: u32) -> Days {
    Days::new(index as u64 * u64::from(days.max(1)) / count as u64)
}

#[cfg(test)]
mod tests {
    use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
    use crate::elements::services::priority_service::PriorityService;
    use chrono::Duration;
    use fractional_index::FractionalIndex;
    use injector::injector_scope::InjectorScope;
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use super::*;
    use crate::common::utils::day_boundary::{local_date, today};
    use crate::elements::entities::card::Card;
    use crate::elements::entities::extract::Extract;
    use crate::elements::repositories::card_repository::CardRepository;
    use crate::elements::repositories::extract_repository::ExtractRepository;
    use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::image_occlusion::repositories::image_occlusion_repository::ImageOcclusionRepository;
    use crate::infrastructure::repositories::sqlite::{
        sqlite_card_repository::SqliteCardRepository,
        sqlite_card_review_log_repository::SqliteCardReviewLogRepository,
        sqlite_card_review_repository::SqliteCardReviewRepository,
        sqlite_extract_repository::SqliteExtractRepository,
        sqlite_image_occlusion_repository::SqliteImageOcclusionRepository,
        sqlite_learning_asset_repository::SqliteLearningAssetRepository,
        sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository,
        sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository,
        sqlite_meta_repository::SqliteMetaRepository,
        sqlite_study_profile_repository::SqliteStudyProfileRepository,
    };
    use crate::study::repositories::card_review_log_repository::CardReviewLogRepository;
    use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
    use crate::study::repositories::study_profile_repository::StudyProfileRepository;
    use crate::study::services::implementations::default_card_grading_service::DefaultCardGradingService;
    use crate::study::services::implementations::default_learning_asset_scheduling_service::DefaultLearningAssetSchedulingService;
    use crate::study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService;
    use crate::study::services::profile_resolution_service::ProfileResolutionService;
    use crate::test_utils::create_test_injector;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        register_scope!(
            injector,
            dyn CardReviewLogRepository,
            SqliteCardReviewLogRepository
        );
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
        register_scope!(
            injector,
            dyn ImageOcclusionRepository,
            SqliteImageOcclusionRepository
        );
        register_scope!(injector, dyn CardGradingService, DefaultCardGradingService);
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn LearningAssetSchedulingService,
            DefaultLearningAssetSchedulingService
        );
        register_scope!(
            injector,
            dyn DueSpreadingService,
            DefaultDueSpreadingService
        );
        injector
    }

    /// Creates `count` cards, highest priority first, the last one suspended when asked.
    async fn create_cards(
        scope: &InjectorScope<'_>,
        count: usize,
        suspend_last: bool,
    ) -> Vec<ElementId> {
        let repository = scope.resolve::<dyn CardRepository>().await;
        let mut priority = FractionalIndex::default();
        let mut ids = Vec::new();
        for index in 0..count {
            let element_id = ElementId::Card(Uuid::new_v4());
            repository
                .create(Card {
                    meta: Meta {
                        element_id,
                        name: "test".into(),
                        name_source: NameSource::Manual,
                        suspended: suspend_last && index == count - 1,
                        parent: None,
                        position: priority.clone(),
                        priority: priority.clone(),
                        study_profile_id: None,
                        bibliographical_source_id: None,
                        derived_from: None,
                        created_at: Utc::now(),
                        modified_at: Utc::now(),
                    },
                    content: Default::default(),
                })
                .await
                .unwrap();
            priority = FractionalIndex::new_after(&priority);
            ids.push(element_id);
        }
        ids
    }

    async fn due_days(
        scope: &InjectorScope<'_>,
        ids: &[ElementId],
        first_day: NaiveDate,
    ) -> Vec<i64> {
        let repository = scope.resolve::<dyn CardReviewRepository>().await;
        let mut days = Vec::new();
        for id in ids {
            let review = repository.get_by_card_id(id.id()).await.unwrap().unwrap();
            days.push((local_date(review.due) - first_day).num_days());
        }
        days
    }

    #[test]
    fn day_of_uneven_count_keeps_days_within_one_of_each_other() {
        // Arrange

        let (count, days) = (10, 4);

        // Act

        let mut per_day = vec![0; days as usize];
        for index in 0..count {
            let day = NaiveDate::MIN + day_of(index, count, days);
            per_day[(day - NaiveDate::MIN).num_days() as usize] += 1;
        }

        // Assert

        assert_eq!(vec![3, 2, 3, 2], per_day);
    }

    #[tokio::test]
    async fn spread_more_elements_than_days_puts_the_highest_priority_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_cards(&scope, 4, false).await;
        let service = scope.resolve::<dyn DueSpreadingService>().await;
        let first_day = today();
        let shuffled = [ids[2], ids[0], ids[3], ids[1]];

        // Act

        service.spread(&shuffled, first_day, 2).await.unwrap();

        // Assert

        assert_eq!(vec![0, 0, 1, 1], due_days(&scope, &ids, first_day).await);
    }

    #[tokio::test]
    async fn plan_suspended_and_folder_elements_are_skipped() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let mut ids = create_cards(&scope, 6, true).await;
        ids.push(ElementId::Folder(Uuid::new_v4()));
        let service = scope.resolve::<dyn DueSpreadingService>().await;

        // Act

        let actual = service.plan(&ids, 3).await.unwrap();

        // Assert

        let expected = DueSpreadPlan {
            count: 5,
            skipped: 2,
            least_per_day: 1,
            most_per_day: 2,
        };
        assert_eq!(expected, actual);
    }

    async fn create_extract(scope: &InjectorScope<'_>) -> ElementId {
        let element_id = ElementId::Extract(Uuid::new_v4());
        scope
            .resolve::<dyn ExtractRepository>()
            .await
            .create(Extract {
                meta: Meta {
                    element_id,
                    name: "test".into(),
                    name_source: NameSource::Manual,
                    suspended: false,
                    parent: None,
                    position: FractionalIndex::default(),
                    priority: FractionalIndex::default(),
                    study_profile_id: None,
                    bibliographical_source_id: None,
                    derived_from: None,
                    created_at: Utc::now(),
                    modified_at: Utc::now(),
                },
                content: String::new().into(),
                interval_multiplier: 1.0,
            })
            .await
            .unwrap();
        element_id
    }

    async fn make_due(scope: &InjectorScope<'_>, id: ElementId, days_from_now: i64) {
        scope
            .resolve::<dyn CardGradingService>()
            .await
            .set_due(id.id(), Utc::now() + Duration::days(days_from_now))
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn undo_spread_unchanged_elements_restores_their_old_due_dates() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_cards(&scope, 2, false).await;
        let service = scope.resolve::<dyn DueSpreadingService>().await;
        let today = today();
        for &id in &ids {
            make_due(&scope, id, -5).await;
        }
        let before = due_days(&scope, &ids, today).await;
        let spread_dues = service.spread(&ids, today, 10).await.unwrap();

        // Act

        service.undo_spread(&spread_dues).await.unwrap();

        // Assert

        assert_eq!(before, due_days(&scope, &ids, today).await);
    }

    #[tokio::test]
    async fn undo_spread_element_made_due_another_day_since_keeps_its_new_due_date() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let ids = create_cards(&scope, 2, false).await;
        let service = scope.resolve::<dyn DueSpreadingService>().await;
        let today = today();
        let spread_dues = service.spread(&ids, today + Days::new(3), 1).await.unwrap();
        make_due(&scope, ids[0], 20).await;
        let changed = due_days(&scope, &ids[..1], today).await[0];

        // Act

        service.undo_spread(&spread_dues).await.unwrap();

        // Assert

        assert_eq!(vec![changed, 0], due_days(&scope, &ids, today).await);
    }

    #[tokio::test]
    async fn undo_spread_element_finished_since_stays_finished() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_id = create_extract(&scope).await;
        let service = scope.resolve::<dyn DueSpreadingService>().await;
        let first_day = today() + Days::new(3);
        let spread_dues = service.spread(&[element_id], first_day, 1).await.unwrap();
        scope
            .resolve::<dyn LearningAssetSchedulingService>()
            .await
            .finish(element_id, None)
            .await
            .unwrap();

        // Act

        service.undo_spread(&spread_dues).await.unwrap();

        // Assert

        let review = scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .get_by_element_id(element_id.id())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(1, spread_dues.len());
        assert!(review.finished_at.is_some());
    }
}
