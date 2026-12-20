use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::recall::entities::recall_section_start::RecallSectionStart;
use crate::recall::repositories::recall_section_repository::RecallSectionRepository;
use crate::recall::value_objects::recall_section_settings::RecallSectionSettings;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;
use crate::recall::value_objects::stale_split::StaleSplit;

#[derive(ScopeInjectable)]
pub struct SqliteRecallSectionRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl RecallSectionRepository for SqliteRecallSectionRepository {
    async fn get_settings(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Option<RecallSectionSettings>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query!(
            r#"SELECT heading_level, min_words
            FROM recall_section_settings
            WHERE learning_asset_id = $1"#,
            learning_asset_id.hyphenated()
        )
        .fetch_optional(&mut *tx)
        .await?;

        Ok(row.map(|row| RecallSectionSettings {
            heading_level: u8::try_from(row.heading_level).unwrap_or(u8::MAX),
            min_words: u32::try_from(row.min_words).unwrap_or(u32::MAX),
        }))
    }

    async fn save_settings(
        &self,
        learning_asset_id: Uuid,
        settings: RecallSectionSettings,
    ) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        // Unchanged settings aren't written, or sync would send the row again.
        sqlx::query!(
            "INSERT INTO recall_section_settings (learning_asset_id, heading_level, min_words) \
             VALUES ($1, $2, $3) \
             ON CONFLICT (learning_asset_id) DO UPDATE \
             SET heading_level = excluded.heading_level, min_words = excluded.min_words \
             WHERE heading_level IS NOT excluded.heading_level OR min_words IS NOT excluded.min_words",
            learning_asset_id.hyphenated(),
            settings.heading_level,
            settings.min_words,
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_starts(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<RecallSectionStart>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT section_key, seq, block, heading
            FROM recall_sections
            WHERE learning_asset_id = $1
            ORDER BY seq, block"#,
            learning_asset_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        rows.into_iter()
            .map(|row| {
                Ok(RecallSectionStart {
                    id: SectionId {
                        learning_asset_id,
                        section_key: SectionKey::try_from(row.section_key)
                            .map_err(|err| RepositoryError::QueryFailed(Box::new(err)))?,
                    },
                    position: ReadingPosition {
                        split: u32::try_from(row.seq).unwrap_or(u32::MAX),
                        block: u32::try_from(row.block).unwrap_or(u32::MAX),
                    },
                    heading: row.heading,
                })
            })
            .collect()
    }

    async fn save_starts(&self, starts: &[RecallSectionStart]) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        for start in starts {
            // An unchanged start isn't written, or sync would send the row again.
            sqlx::query!(
                "INSERT INTO recall_sections (learning_asset_id, section_key, seq, block, heading) \
                 VALUES ($1, $2, $3, $4, $5) \
                 ON CONFLICT (learning_asset_id, section_key) DO UPDATE \
                 SET seq = excluded.seq, block = excluded.block, heading = excluded.heading \
                 WHERE seq IS NOT excluded.seq OR block IS NOT excluded.block \
                 OR heading IS NOT excluded.heading",
                start.id.learning_asset_id.hyphenated(),
                start.id.section_key.as_str(),
                start.position.split,
                start.position.block,
                start.heading,
            )
            .execute(&mut *tx)
            .await?;
        }
        Ok(())
    }

    async fn delete_starts(&self, ids: &[SectionId]) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        for id in ids {
            sqlx::query!(
                "DELETE FROM recall_sections WHERE learning_asset_id = $1 AND section_key = $2",
                id.learning_asset_id.hyphenated(),
                id.section_key.as_str(),
            )
            .execute(&mut *tx)
            .await?;
        }
        Ok(())
    }

    async fn get_stale_splits(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<StaleSplit>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT seq, edits FROM recall_stale_splits WHERE learning_asset_id = $1 ORDER BY seq"#,
            learning_asset_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| StaleSplit {
                seq: u32::try_from(row.seq).unwrap_or(u32::MAX),
                edits: u32::try_from(row.edits).unwrap_or(u32::MAX),
            })
            .collect())
    }

    async fn clear_stale_splits(
        &self,
        learning_asset_id: Uuid,
        splits: &[StaleSplit],
    ) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        for split in splits {
            sqlx::query!(
                "DELETE FROM recall_stale_splits WHERE learning_asset_id = $1 AND seq = $2 AND edits = $3",
                learning_asset_id.hyphenated(),
                split.seq,
                split.edits,
            )
            .execute(&mut *tx)
            .await?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::elements::entities::learning_asset_split::LearningAssetSplit;
    use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
    use crate::elements::value_objects::lexical_document::LexicalDocument;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_checkpoint_repository::tests::{
        create_learning_asset_with_splits, initialize_test_injector,
    };

    const SETTINGS: RecallSectionSettings = RecallSectionSettings {
        heading_level: 2,
        min_words: 600,
    };

    fn paragraph(text: &str) -> LexicalDocument {
        format!(
            r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
        )
        .into()
    }

    fn section_id(learning_asset_id: Uuid, key: &str) -> SectionId {
        SectionId {
            learning_asset_id,
            section_key: SectionKey::try_from(key.to_string()).unwrap(),
        }
    }

    fn start(learning_asset_id: Uuid, key: &str, split: u32, block: u32) -> RecallSectionStart {
        RecallSectionStart {
            id: section_id(learning_asset_id, key),
            position: ReadingPosition { split, block },
            heading: "Heading".to_string(),
        }
    }

    #[tokio::test]
    async fn save_starts_moved_start_replaces_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_learning_asset_with_splits(&scope, &[]).await;
        let repo = scope.resolve::<dyn RecallSectionRepository>().await;
        repo.save_starts(&[start(id, "one#0", 0, 0), start(id, "two#0", 0, 4)])
            .await
            .unwrap();

        // Act

        repo.save_starts(&[start(id, "two#0", 1, 0)]).await.unwrap();
        repo.delete_starts(&[section_id(id, "one#0")])
            .await
            .unwrap();
        let actual = repo.get_starts(id).await.unwrap();

        // Assert

        assert_eq!(vec![start(id, "two#0", 1, 0)], actual);
    }

    #[tokio::test]
    async fn get_stale_splits_split_edited_after_placing_returns_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_learning_asset_with_splits(&scope, &[paragraph("a"), paragraph("b")]).await;
        let repo = scope.resolve::<dyn RecallSectionRepository>().await;
        repo.save_settings(id, SETTINGS).await.unwrap();
        let assets = scope.resolve::<dyn LearningAssetRepository>().await;

        // Act

        assets
            .update_content(id, LearningAssetSplit::new(1, paragraph("b edited")))
            .await
            .unwrap();
        let actual = repo.get_stale_splits(id).await.unwrap();

        // Assert

        assert_eq!(vec![StaleSplit { seq: 1, edits: 1 }], actual);
    }

    #[tokio::test]
    async fn clear_stale_splits_split_edited_again_since_read_keeps_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_learning_asset_with_splits(&scope, &[paragraph("a")]).await;
        let repo = scope.resolve::<dyn RecallSectionRepository>().await;
        let assets = scope.resolve::<dyn LearningAssetRepository>().await;
        assets
            .update_content(id, LearningAssetSplit::new(0, paragraph("a edited")))
            .await
            .unwrap();
        let read = repo.get_stale_splits(id).await.unwrap();
        assets
            .update_content(id, LearningAssetSplit::new(0, paragraph("a edited twice")))
            .await
            .unwrap();

        // Act

        repo.clear_stale_splits(id, &read).await.unwrap();
        let actual = repo.get_stale_splits(id).await.unwrap();

        // Assert

        assert_eq!(vec![StaleSplit { seq: 0, edits: 2 }], actual);
    }
}
