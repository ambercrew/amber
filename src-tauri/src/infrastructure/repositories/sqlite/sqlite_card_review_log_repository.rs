use std::collections::HashSet;
use std::sync::Arc;

use crate::common::repository_error::RepositoryError;
use crate::infrastructure::repositories::sqlite::ids_json::ids_json;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::study::entities::card_review_log::CardReviewLog;
use crate::study::repositories::card_review_log_repository::CardReviewLogRepository;
use crate::study::value_objects::rating::Rating;
use async_trait::async_trait;
use chrono::{DateTime, Utc};
use injector_derive::ScopeInjectable;
use uuid::Uuid;

#[derive(ScopeInjectable)]
pub struct SqliteCardReviewLogRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl CardReviewLogRepository for SqliteCardReviewLogRepository {
    async fn create(&self, log: &CardReviewLog) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rating = log.rating.as_str();

        sqlx::query!(
            r#"INSERT INTO card_review_logs
                (id, card_id, reviewed_at, rating, duration_ms)
            VALUES ($1, $2, datetime($3), $4, $5)"#,
            log.id.hyphenated(),
            log.card_id.map(|id| id.hyphenated()),
            log.reviewed_at,
            rating,
            log.duration_ms,
        )
        .execute(&mut *tx)
        .await?;

        Ok(())
    }

    async fn get_card_histories(&self) -> Result<Vec<CardReviewLog>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT
                id AS "id!: uuid::fmt::Hyphenated",
                card_id AS "card_id: uuid::fmt::Hyphenated",
                reviewed_at AS "reviewed_at!: DateTime<Utc>",
                rating AS "rating!: String",
                duration_ms AS "duration_ms: u32"
            FROM card_review_logs
            WHERE card_id IS NOT NULL
            ORDER BY card_id, reviewed_at, rowid"#,
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| CardReviewLog {
                id: row.id.into_uuid(),
                card_id: row.card_id.map(|id| id.into_uuid()),
                reviewed_at: row.reviewed_at,
                rating: Rating::from(row.rating.as_str()),
                duration_ms: row.duration_ms,
            })
            .collect())
    }

    async fn get_review_seconds(&self) -> Result<HashSet<i64>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let seconds = sqlx::query_scalar!(
            r#"SELECT CAST(strftime('%s', reviewed_at) AS INTEGER) AS "second!: i64"
            FROM card_review_logs"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(seconds.into_iter().collect())
    }

    async fn get_card_histories_of(
        &self,
        card_ids: &[Uuid],
    ) -> Result<Vec<CardReviewLog>, RepositoryError> {
        if card_ids.is_empty() {
            return Ok(Vec::new());
        }
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let ids = ids_json(card_ids.iter().copied());
        let rows = sqlx::query!(
            r#"SELECT
                id AS "id!: uuid::fmt::Hyphenated",
                card_id AS "card_id: uuid::fmt::Hyphenated",
                reviewed_at AS "reviewed_at!: DateTime<Utc>",
                rating AS "rating!: String",
                duration_ms AS "duration_ms: u32"
            FROM card_review_logs
            WHERE card_id IN (SELECT value FROM json_each($1))
            ORDER BY card_id, reviewed_at, rowid"#,
            ids,
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| CardReviewLog {
                id: row.id.into_uuid(),
                card_id: row.card_id.map(|id| id.into_uuid()),
                reviewed_at: row.reviewed_at,
                rating: Rating::from(row.rating.as_str()),
                duration_ms: row.duration_ms,
            })
            .collect())
    }

    async fn get_cards_first_reviewed_since(
        &self,
        since: DateTime<Utc>,
    ) -> Result<Vec<Uuid>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        // Named, as the planner otherwise walks every log by `card_id` to serve the DISTINCT.
        let rows = sqlx::query!(
            r#"SELECT DISTINCT l.card_id AS "card_id!: uuid::fmt::Hyphenated"
            FROM card_review_logs l INDEXED BY card_review_logs_reviewed_at_index
            LEFT JOIN card_reviews cr ON cr.card_id = l.card_id
            WHERE l.reviewed_at >= datetime($1)
              AND l.card_id IS NOT NULL
              AND (cr.reset_at IS NULL OR l.reviewed_at >= cr.reset_at)
              AND NOT EXISTS (
                  SELECT 1 FROM card_review_logs earlier
                  WHERE earlier.card_id = l.card_id
                    AND earlier.reviewed_at < datetime($1)
                    AND (cr.reset_at IS NULL OR earlier.reviewed_at >= cr.reset_at)
              )"#,
            since
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| row.card_id.into_uuid())
            .collect())
    }

    async fn get_sibling_reviews_since(
        &self,
        since: DateTime<Utc>,
    ) -> Result<Vec<(Uuid, Uuid)>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        // Siblings as in `get_due_cards`: same occlusion, else same parent extract.
        let rows = sqlx::query!(
            r#"SELECT DISTINCT
                COALESCE(ioc.occlusion_id, p.element_id) AS "sibling_group!: uuid::fmt::Hyphenated",
                l.card_id AS "card_id!: uuid::fmt::Hyphenated"
            FROM card_review_logs l INDEXED BY card_review_logs_reviewed_at_index
            JOIN meta m ON m.element_id = l.card_id
            LEFT JOIN image_occlusion_cards ioc ON ioc.card_id = l.card_id
            LEFT JOIN meta p ON p.element_id = m.parent_id AND p.element_type = 'extract'
            WHERE l.reviewed_at >= datetime($1)
              AND COALESCE(ioc.occlusion_id, p.element_id) IS NOT NULL"#,
            since
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| (row.sibling_group.into_uuid(), row.card_id.into_uuid()))
            .collect())
    }

    async fn count_cards_since_last_reading(
        &self,
        since: DateTime<Utc>,
    ) -> Result<u32, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let count = sqlx::query_scalar!(
            r#"SELECT COUNT(DISTINCT card_id) AS "count!: u32"
            FROM card_review_logs INDEXED BY card_review_logs_reviewed_at_index
            WHERE reviewed_at >= datetime($1)
              AND reviewed_at > COALESCE((SELECT MAX(reviewed_at) FROM learning_asset_review_logs), '')"#,
            since
        )
        .fetch_one(&mut *tx)
        .await?;

        Ok(count)
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use chrono::{Duration, TimeZone};
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use crate::{
        elements::repositories::meta_repository::MetaRepository,
        elements::{
            entities::card::Card,
            repositories::card_repository::CardRepository,
            value_objects::{element_id::ElementId, meta::Meta},
        },
        infrastructure::repositories::sqlite::{
            sqlite_card_repository::SqliteCardRepository,
            sqlite_card_review_repository::SqliteCardReviewRepository,
            sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository,
            sqlite_meta_repository::SqliteMetaRepository,
        },
        study::entities::card_review::CardReview,
        study::entities::learning_asset_review_log::LearningAssetReviewLog,
        study::repositories::card_review_repository::CardReviewRepository,
        study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository,
        study::value_objects::card_state::CardState,
        study::value_objects::learning_asset_action::LearningAssetAction,
        study::value_objects::rating::Rating,
        test_utils::create_test_injector,
    };

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn CardReviewLogRepository,
            SqliteCardReviewLogRepository
        );
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        injector
    }

    async fn create_card(card_repo: &Arc<dyn CardRepository>) -> Uuid {
        let card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: Meta {
                    element_id: ElementId::Card(card_id),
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
                content: Default::default(),
            })
            .await
            .unwrap();
        card_id
    }

    fn make_log(card_id: Uuid, reviewed_at: DateTime<Utc>) -> CardReviewLog {
        CardReviewLog {
            id: Uuid::new_v4(),
            card_id: Some(card_id),
            reviewed_at,
            rating: Rating::Good,
            duration_ms: Some(1500),
        }
    }

    #[tokio::test]
    async fn create_valid_log_succeeds() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewLogRepository>().await;
        let card_id = create_card(&card_repo).await;
        let log = make_log(card_id, Utc::now());

        // Act

        let result = repo.create(&log).await;

        // Assert

        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn count_cards_since_last_reading_counts_each_card_after_it_once() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        register_scope!(
            injector,
            dyn LearningAssetReviewLogRepository,
            SqliteLearningAssetReviewLogRepository
        );
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewLogRepository>().await;
        let reading_repo = scope
            .resolve::<dyn LearningAssetReviewLogRepository>()
            .await;
        let start = Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap();
        let minute = |minutes| start + Duration::minutes(minutes);
        let [first, second] = [create_card(&card_repo).await, create_card(&card_repo).await];
        for (card_id, minutes) in [(first, 1), (first, 3), (second, 4), (second, 5)] {
            repo.create(&make_log(card_id, minute(minutes)))
                .await
                .unwrap();
        }

        // Act

        let before_reading = repo.count_cards_since_last_reading(minute(4)).await;
        reading_repo
            .create(&LearningAssetReviewLog {
                id: Uuid::new_v4(),
                element_id: None,
                reviewed_at: minute(2),
                action: LearningAssetAction::Next,
                duration_ms: None,
            })
            .await
            .unwrap();
        let after_reading = repo.count_cards_since_last_reading(start).await;

        // Assert

        assert_eq!(1, before_reading.unwrap());
        assert_eq!(2, after_reading.unwrap());
    }

    #[tokio::test]
    async fn get_card_histories_logs_of_two_cards_returns_them_ordered_by_card_then_time() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewLogRepository>().await;
        let mut card_ids = [create_card(&card_repo).await, create_card(&card_repo).await];
        card_ids.sort_by_key(|id| id.hyphenated().to_string());
        let start = Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap();
        let expected = vec![
            make_log(card_ids[0], start),
            make_log(card_ids[0], start + Duration::days(2)),
            make_log(card_ids[1], start + Duration::days(1)),
        ];
        for log in expected.iter().rev() {
            repo.create(log).await.unwrap();
        }

        // Act

        let actual = repo.get_card_histories().await.unwrap();

        // Assert

        assert_eq!(expected, actual);
    }

    #[tokio::test]
    async fn get_cards_first_reviewed_since_counts_reset_cards_from_their_reset() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let review_repo = scope.resolve::<dyn CardReviewRepository>().await;
        let repo = scope.resolve::<dyn CardReviewLogRepository>().await;
        let [older, reset, fresh] = [
            create_card(&card_repo).await,
            create_card(&card_repo).await,
            create_card(&card_repo).await,
        ];
        let now = Utc::now();
        for card_id in [older, reset] {
            repo.create(&make_log(card_id, now - Duration::days(2)))
                .await
                .unwrap();
            repo.create(&make_log(card_id, now + Duration::seconds(2)))
                .await
                .unwrap();
        }
        review_repo
            .upsert(&CardReview {
                card_id: reset,
                due: now,
                stability: 0.0,
                stability_fast: 0.0,
                difficulty: 0.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();
        review_repo.mark_reset(reset).await.unwrap();
        repo.create(&make_log(fresh, now)).await.unwrap();

        // Act

        let mut actual = repo
            .get_cards_first_reviewed_since(now - Duration::hours(1))
            .await
            .unwrap();

        // Assert

        actual.sort();
        let mut expected = vec![reset, fresh];
        expected.sort();
        assert_eq!(expected, actual);
    }
}
