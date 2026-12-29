use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use fractional_index::FractionalIndex;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::infrastructure::repositories::sqlite::ids_json::ids_json;
use crate::infrastructure::repositories::sqlite::sqlite_rows::card_review_row::CardReviewRow;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::study::entities::card_review::CardReview;
use crate::study::repositories::card_review_repository::CardReviewRepository;
use crate::study::value_objects::due_element::DueElement;
use crate::study::value_objects::due_window::DueWindow;

#[derive(ScopeInjectable)]
pub struct SqliteCardReviewRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl CardReviewRepository for SqliteCardReviewRepository {
    async fn get_by_card_id(&self, card_id: Uuid) -> Result<Option<CardReview>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            CardReviewRow,
            r#"SELECT
                card_id as "card_id: _",
                due as "due: _",
                stability,
                stability_fast,
                difficulty,
                reps,
                lapses,
                state,
                last_reviewed as "last_reviewed: _",
                scheduled_days,
                learning_steps
            FROM card_reviews
            WHERE card_id = $1"#,
            card_id.hyphenated()
        )
        .fetch_optional(&mut *tx)
        .await?;

        Ok(row.map(|value| value.into()))
    }

    async fn get_all(&self) -> Result<Vec<CardReview>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            CardReviewRow,
            r#"SELECT
                card_id as "card_id: _",
                due as "due: _",
                stability,
                stability_fast,
                difficulty,
                reps,
                lapses,
                state,
                last_reviewed as "last_reviewed: _",
                scheduled_days,
                learning_steps
            FROM card_reviews"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn get_under(&self, element_ids: &[Uuid]) -> Result<Vec<CardReview>, RepositoryError> {
        let ids = ids_json(element_ids.iter().copied());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            CardReviewRow,
            r#"WITH RECURSIVE subtree(id) AS (
                   SELECT value FROM json_each($1)
                   UNION
                   SELECT child.element_id FROM meta child JOIN subtree ON child.parent_id = subtree.id
               )
               SELECT
                card_id as "card_id: _",
                due as "due: _",
                stability,
                stability_fast,
                difficulty,
                reps,
                lapses,
                state,
                last_reviewed as "last_reviewed: _",
                scheduled_days,
                learning_steps
            FROM card_reviews
            WHERE card_id IN (SELECT id FROM subtree)"#,
            ids
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn get_due_moved_times(&self) -> Result<HashMap<Uuid, DateTime<Utc>>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT
                card_id as "card_id: uuid::fmt::Hyphenated",
                due_moved_at as "due_moved_at!: DateTime<Utc>"
            FROM card_reviews
            WHERE due_moved_at IS NOT NULL"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| (row.card_id.into_uuid(), row.due_moved_at))
            .collect())
    }

    async fn get_reset_times(&self) -> Result<HashMap<Uuid, DateTime<Utc>>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT
                card_id as "card_id: uuid::fmt::Hyphenated",
                reset_at as "reset_at!: DateTime<Utc>"
            FROM card_reviews
            WHERE reset_at IS NOT NULL"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| (row.card_id.into_uuid(), row.reset_at))
            .collect())
    }

    async fn clear_due_moved(&self, card_id: Uuid) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!(
            "UPDATE card_reviews SET due_moved_at = NULL WHERE card_id = $1",
            card_id.hyphenated(),
        )
        .execute(&mut *tx)
        .await?;

        Ok(())
    }

    async fn mark_reset(&self, card_id: Uuid) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!(
            "UPDATE card_reviews SET reset_at = datetime('now') WHERE card_id = $1",
            card_id.hyphenated(),
        )
        .execute(&mut *tx)
        .await?;

        Ok(())
    }

    async fn upsert(&self, review: &CardReview) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let state = review.state.as_str();

        sqlx::query!(
            r#"INSERT INTO card_reviews
                (card_id, due, stability, difficulty, reps, lapses, state, last_reviewed,
                 scheduled_days, learning_steps, stability_fast)
            VALUES ($1, datetime($2), $3, $4, $5, $6, $7, datetime($8), $9, $10, $11)
            ON CONFLICT (card_id) DO UPDATE SET
                due = excluded.due,
                stability = excluded.stability,
                stability_fast = excluded.stability_fast,
                difficulty = excluded.difficulty,
                reps = excluded.reps,
                lapses = excluded.lapses,
                state = excluded.state,
                last_reviewed = excluded.last_reviewed,
                scheduled_days = excluded.scheduled_days,
                learning_steps = excluded.learning_steps"#,
            review.card_id.hyphenated(),
            review.due,
            review.stability,
            review.difficulty,
            review.reps,
            review.lapses,
            state,
            review.last_reviewed,
            review.scheduled_days,
            review.learning_steps,
            review.stability_fast,
        )
        .execute(&mut *tx)
        .await?;

        Ok(())
    }

    async fn get_due_cards(&self, window: DueWindow) -> Result<Vec<DueElement>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let due = sqlx::query!(
            // Scans `meta` in table order: walking it through the priority index reads its rows at random.
            r#"SELECT m.element_id as "id: uuid::fmt::Hyphenated", m.name, m.priority,
                (cr.card_id IS NULL OR cr.state = 'new') AS "is_new_card!: bool",
                (cr.state IS 'review') AS "is_review_card!: bool",
                m.study_profile_id AS "study_profile_id: uuid::fmt::Hyphenated",
                m.parent_id AS "parent_id: uuid::fmt::Hyphenated",
                COALESCE(ioc.occlusion_id, p.element_id) AS "sibling_group: uuid::fmt::Hyphenated",
                CASE WHEN cr.state <> 'new' AND cr.due > datetime($1) THEN cr.due END AS "ahead_of: DateTime<Utc>"
            FROM meta m NOT INDEXED
            LEFT JOIN card_reviews cr ON cr.card_id = m.element_id
            -- Siblings as in `get_sibling_reviews_since`: same occlusion, else same parent extract.
            LEFT JOIN image_occlusion_cards ioc ON ioc.card_id = m.element_id
            LEFT JOIN meta p ON p.element_id = m.parent_id AND p.element_type = 'extract'
            WHERE m.element_type = 'card'
              AND m.trashed_at IS NULL
              AND m.suspended = 0
              AND (cr.card_id IS NULL
                   OR cr.due <= datetime($1)
                   OR (cr.due < datetime($2)
                       AND cr.state <> 'new'
                       AND (cr.last_reviewed IS NULL OR cr.last_reviewed < datetime($3))))
              AND EXISTS (SELECT 1 FROM cards c WHERE c.id = m.element_id)"#,
            window.now,
            window.ahead_until,
            window.start_of_today
        )
        .fetch_all(&mut *tx)
        .await?
        .into_iter()
        .map(|row| DueElement {
            element_id: ElementId::Card(row.id.into_uuid()),
            name: row.name,
            priority: FractionalIndex::from_bytes(row.priority).expect("Invalid fractional index"),
            is_new_card: row.is_new_card,
            is_review_card: row.is_review_card,
            sibling_group: row.sibling_group.map(|id| id.into_uuid()),
            study_profile_id: row.study_profile_id.map(|id| id.into_uuid()),
            parent_id: row.parent_id.map(|id| id.into_uuid()),
            ahead_of: row.ahead_of,
        })
        .collect();

        Ok(due)
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::{
        elements::{
            entities::card::Card,
            repositories::{card_repository::CardRepository, meta_repository::MetaRepository},
            value_objects::{element_id::ElementId, meta::Meta},
        },
        infrastructure::repositories::sqlite::{
            sqlite_card_repository::SqliteCardRepository,
            sqlite_meta_repository::SqliteMetaRepository,
        },
        study::value_objects::card_state::CardState,
        test_utils::create_test_injector,
    };

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        injector
    }

    fn make_card_meta(id: Uuid) -> Meta {
        Meta {
            element_id: ElementId::Card(id),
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
        }
    }

    fn make_review(card_id: Uuid) -> CardReview {
        CardReview {
            card_id,
            due: Utc::now(),
            stability: 1.0,
            stability_fast: 1.0,
            difficulty: 5.0,
            reps: 1,
            lapses: 0,
            state: CardState::Learning,
            last_reviewed: Some(Utc::now()),
            scheduled_days: 1,
            learning_steps: 0,
        }
    }

    #[tokio::test]
    async fn upsert_and_get_by_card_id_new_review_returns_same_review() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewRepository>().await;
        let card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: make_card_meta(card_id),
                content: Default::default(),
            })
            .await
            .unwrap();
        let review = make_review(card_id);

        // Act

        repo.upsert(&review).await.unwrap();
        let actual = repo.get_by_card_id(card_id).await.unwrap().unwrap();

        // Assert

        assert_eq!(review.card_id, actual.card_id);
        assert_eq!(review.state, actual.state);
    }

    #[tokio::test]
    async fn upsert_existing_review_updates_in_place() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewRepository>().await;
        let card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: make_card_meta(card_id),
                content: Default::default(),
            })
            .await
            .unwrap();
        repo.upsert(&make_review(card_id)).await.unwrap();

        // Act

        let updated = CardReview {
            reps: 2,
            state: CardState::Review,
            ..make_review(card_id)
        };
        repo.upsert(&updated).await.unwrap();
        let actual = repo.get_by_card_id(card_id).await.unwrap().unwrap();

        // Assert

        assert_eq!(2, actual.reps);
        assert_eq!(CardState::Review, actual.state);
    }

    #[tokio::test]
    async fn get_due_cards_new_and_overdue_cards_returns_both() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewRepository>().await;

        let new_card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: make_card_meta(new_card_id),
                content: Default::default(),
            })
            .await
            .unwrap();

        let overdue_card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: make_card_meta(overdue_card_id),
                content: Default::default(),
            })
            .await
            .unwrap();
        repo.upsert(&CardReview {
            due: Utc::now() - chrono::Duration::days(1),
            ..make_review(overdue_card_id)
        })
        .await
        .unwrap();

        let future_card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: make_card_meta(future_card_id),
                content: Default::default(),
            })
            .await
            .unwrap();
        repo.upsert(&CardReview {
            due: Utc::now() + chrono::Duration::days(30),
            ..make_review(future_card_id)
        })
        .await
        .unwrap();

        // Act

        let due: Vec<Uuid> = repo
            .get_due_cards(DueWindow::new(Utc::now(), None))
            .await
            .unwrap()
            .into_iter()
            .map(|entry| entry.element_id.id())
            .collect();

        // Assert

        assert!(due.contains(&new_card_id));
        assert!(due.contains(&overdue_card_id));
        assert!(!due.contains(&future_card_id));
    }

    #[tokio::test]
    async fn get_due_cards_suspended_card_is_excluded() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let repo = scope.resolve::<dyn CardReviewRepository>().await;

        let card_id = Uuid::new_v4();
        card_repo
            .create(Card {
                meta: Meta {
                    suspended: true,
                    ..make_card_meta(card_id)
                },
                content: Default::default(),
            })
            .await
            .unwrap();

        // Act

        let due = repo
            .get_due_cards(DueWindow::new(Utc::now(), None))
            .await
            .unwrap();

        // Assert

        assert!(due.is_empty());
    }
}
