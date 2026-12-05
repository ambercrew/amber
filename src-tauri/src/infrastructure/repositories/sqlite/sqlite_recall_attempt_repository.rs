use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::recall::entities::recall_attempt::RecallAttempt;
use crate::recall::repositories::recall_attempt_repository::RecallAttemptRepository;
use crate::recall::value_objects::recall_attempt_id::RecallAttemptId;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;

#[derive(ScopeInjectable)]
pub struct SqliteRecallAttemptRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl RecallAttemptRepository for SqliteRecallAttemptRepository {
    async fn get_all(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<RecallAttempt>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT section_key, number, text, finished as "finished: bool", feedback
            FROM recall_attempts
            WHERE learning_asset_id = $1
            ORDER BY section_key, number"#,
            learning_asset_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        rows.into_iter()
            .map(|row| {
                Ok(RecallAttempt {
                    id: RecallAttemptId {
                        section_id: SectionId {
                            learning_asset_id,
                            section_key: SectionKey::try_from(row.section_key)
                                .map_err(|err| RepositoryError::QueryFailed(Box::new(err)))?,
                        },
                        number: u32::try_from(row.number).unwrap_or(u32::MAX),
                    },
                    text: row.text,
                    finished: row.finished,
                    feedback: row
                        .feedback
                        .map(|json| serde_json::from_str(&json))
                        .transpose()
                        .map_err(|err| RepositoryError::QueryFailed(Box::new(err)))?,
                })
            })
            .collect()
    }

    async fn save(&self, attempt: &RecallAttempt) -> Result<(), RepositoryError> {
        let feedback = attempt
            .feedback
            .as_ref()
            .map(|feedback| serde_json::to_string(feedback).expect("feedback always serializes"));
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            "INSERT INTO recall_attempts (learning_asset_id, section_key, number, text, finished, feedback) \
             VALUES ($1, $2, $3, $4, $5, $6) \
             ON CONFLICT (learning_asset_id, section_key, number) \
             DO UPDATE SET text = excluded.text, finished = excluded.finished, feedback = excluded.feedback",
            attempt.id.section_id.learning_asset_id.hyphenated(),
            attempt.id.section_id.section_key.as_str(),
            attempt.id.number,
            attempt.text,
            attempt.finished,
            feedback,
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_attempted_keys(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<SectionKey>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT DISTINCT section_key FROM recall_attempts WHERE learning_asset_id = $1"#,
            learning_asset_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        rows.into_iter()
            .map(|row| {
                SectionKey::try_from(row.section_key)
                    .map_err(|err| RepositoryError::QueryFailed(Box::new(err)))
            })
            .collect()
    }

    async fn delete_from(&self, section_id: &SectionId, from: u32) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            "DELETE FROM recall_attempts WHERE learning_asset_id = $1 AND section_key = $2 AND number >= $3",
            section_id.learning_asset_id.hyphenated(),
            section_id.section_key.as_str(),
            from,
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_checkpoint_repository::tests::{
        checkpoint, create_learning_asset, initialize_test_injector,
    };
    use crate::recall::repositories::recall_checkpoint_repository::RecallCheckpointRepository;
    use crate::recall::value_objects::recall_checkpoint_status::RecallCheckpointStatus;

    fn attempt(section_id: &SectionId, number: u32, text: &str) -> RecallAttempt {
        RecallAttempt {
            id: RecallAttemptId {
                section_id: section_id.clone(),
                number,
            },
            text: text.to_string(),
            finished: false,
            feedback: None,
        }
    }

    #[tokio::test]
    async fn save_existing_number_replaces_that_attempt() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let asset_id = create_learning_asset(&scope).await;
        let saved = checkpoint(asset_id, "intro#0", RecallCheckpointStatus::Shown);
        scope
            .resolve::<dyn RecallCheckpointRepository>()
            .await
            .save(&saved)
            .await
            .unwrap();
        let repo = scope.resolve::<dyn RecallAttemptRepository>().await;
        repo.save(&attempt(&saved.id, 0, "First")).await.unwrap();
        repo.save(&attempt(&saved.id, 1, "Draft")).await.unwrap();

        // Act

        repo.save(&attempt(&saved.id, 1, "Second")).await.unwrap();
        let actual = repo.get_all(asset_id).await.unwrap();

        // Assert

        assert_eq!(
            vec![
                attempt(&saved.id, 0, "First"),
                attempt(&saved.id, 1, "Second")
            ],
            actual
        );
    }

    #[tokio::test]
    async fn delete_from_later_number_keeps_earlier_attempts() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let asset_id = create_learning_asset(&scope).await;
        let saved = checkpoint(asset_id, "intro#0", RecallCheckpointStatus::Shown);
        scope
            .resolve::<dyn RecallCheckpointRepository>()
            .await
            .save(&saved)
            .await
            .unwrap();
        let repo = scope.resolve::<dyn RecallAttemptRepository>().await;
        repo.save(&attempt(&saved.id, 0, "First")).await.unwrap();
        repo.save(&attempt(&saved.id, 1, "Retry")).await.unwrap();

        // Act

        repo.delete_from(&saved.id, 1).await.unwrap();
        let actual = repo.get_all(asset_id).await.unwrap();

        // Assert

        assert_eq!(vec![attempt(&saved.id, 0, "First")], actual);
    }

    #[tokio::test]
    async fn get_attempted_keys_several_attempts_returns_each_key_once() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let asset_id = create_learning_asset(&scope).await;
        let intro = checkpoint(asset_id, "intro#0", RecallCheckpointStatus::Shown).id;
        let repo = scope.resolve::<dyn RecallAttemptRepository>().await;
        repo.save(&attempt(&intro, 0, "First")).await.unwrap();
        repo.save(&attempt(&intro, 1, "Second")).await.unwrap();

        // Act

        let actual = repo.get_attempted_keys(asset_id).await.unwrap();

        // Assert

        assert_eq!(vec![intro.section_key], actual);
    }
}
