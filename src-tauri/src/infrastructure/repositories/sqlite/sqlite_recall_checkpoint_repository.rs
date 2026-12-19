use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::recall::entities::recall_checkpoint::RecallCheckpoint;
use crate::recall::repositories::recall_checkpoint_repository::RecallCheckpointRepository;
use crate::recall::value_objects::recall_checkpoint_status::RecallCheckpointStatus;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;

#[derive(ScopeInjectable)]
pub struct SqliteRecallCheckpointRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl RecallCheckpointRepository for SqliteRecallCheckpointRepository {
    async fn get_all(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<RecallCheckpoint>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT section_key, status
            FROM recall_checkpoints
            WHERE learning_asset_id = $1"#,
            learning_asset_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        rows.into_iter()
            .map(|row| {
                Ok(RecallCheckpoint {
                    id: SectionId {
                        learning_asset_id,
                        section_key: SectionKey::try_from(row.section_key)
                            .map_err(|err| RepositoryError::QueryFailed(Box::new(err)))?,
                    },
                    status: RecallCheckpointStatus::from(row.status.as_str()),
                })
            })
            .collect()
    }

    async fn save(&self, checkpoint: &RecallCheckpoint) -> Result<(), RepositoryError> {
        let status = checkpoint.status.as_str();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        // An unchanged status isn't written, or sync would send the row again.
        sqlx::query!(
            "INSERT INTO recall_checkpoints (learning_asset_id, section_key, status) VALUES ($1, $2, $3) \
             ON CONFLICT (learning_asset_id, section_key) DO UPDATE SET status = excluded.status \
             WHERE status IS NOT excluded.status",
            checkpoint.id.learning_asset_id.hyphenated(),
            checkpoint.id.section_key.as_str(),
            status,
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use crate::elements::value_objects::lexical_document::LexicalDocument;
    use crate::elements::value_objects::name_source::NameSource;
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, injector_scope::InjectorScope, register_scope};

    use crate::{
        elements::{
            entities::{folder::Folder, learning_asset::LearningAsset},
            repositories::{
                folder_repository::FolderRepository,
                learning_asset_repository::LearningAssetRepository,
                meta_repository::MetaRepository,
            },
            value_objects::{
                element_id::ElementId, learning_asset_content::LearningAssetContent, meta::Meta,
                reading_position::ReadingPosition,
            },
        },
        infrastructure::repositories::sqlite::{
            sqlite_folder_repository::SqliteFolderRepository,
            sqlite_learning_asset_repository::SqliteLearningAssetRepository,
            sqlite_meta_repository::SqliteMetaRepository,
        },
        test_utils::create_test_injector,
    };

    use super::*;
    use crate::elements::entities::learning_asset_split::LearningAssetSplit;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_attempt_repository::SqliteRecallAttemptRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_section_repository::SqliteRecallSectionRepository;
    use crate::recall::repositories::recall_attempt_repository::RecallAttemptRepository;
    use crate::recall::repositories::recall_section_repository::RecallSectionRepository;

    pub(crate) async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn RecallCheckpointRepository,
            SqliteRecallCheckpointRepository
        );
        register_scope!(
            injector,
            dyn RecallAttemptRepository,
            SqliteRecallAttemptRepository
        );
        register_scope!(
            injector,
            dyn RecallSectionRepository,
            SqliteRecallSectionRepository
        );
        injector
    }

    fn make_meta(id: ElementId) -> Meta {
        Meta {
            element_id: id,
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

    /// Creates a learning asset without content under a fresh folder and returns its id.
    pub(crate) async fn create_learning_asset(scope: &InjectorScope<'_>) -> Uuid {
        create_learning_asset_with_splits(scope, &[]).await
    }

    /// Creates a learning asset with a split per Lexical content, under a fresh folder, and returns its id.
    pub(crate) async fn create_learning_asset_with_splits(
        scope: &InjectorScope<'_>,
        contents: &[LexicalDocument],
    ) -> Uuid {
        let folder = Folder {
            meta: make_meta(ElementId::Folder(Uuid::new_v4())),
        };
        let learning_asset = LearningAsset {
            r#type: Default::default(),
            interval_multiplier: 1.2,
            meta: Meta {
                parent: Some(folder.meta.element_id),
                ..make_meta(ElementId::LearningAsset(Uuid::new_v4()))
            },
            read_point: ReadingPosition::default(),
        };
        let id = learning_asset.meta.element_id.id();
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .create(
                learning_asset,
                LearningAssetContent::Extracted(
                    contents
                        .iter()
                        .enumerate()
                        .map(|(seq, content)| LearningAssetSplit::new(seq as u32, content.clone()))
                        .collect(),
                ),
            )
            .await
            .unwrap();
        id
    }

    pub(crate) fn checkpoint(
        learning_asset_id: Uuid,
        section_key: &str,
        status: RecallCheckpointStatus,
    ) -> RecallCheckpoint {
        RecallCheckpoint {
            id: SectionId {
                learning_asset_id,
                section_key: SectionKey::try_from(section_key.to_string()).unwrap(),
            },
            status,
        }
    }

    #[tokio::test]
    async fn get_all_no_checkpoints_returns_empty() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_learning_asset(&scope).await;
        let repo = scope.resolve::<dyn RecallCheckpointRepository>().await;

        // Act

        let actual = repo.get_all(id).await.unwrap();

        // Assert

        assert!(actual.is_empty());
    }

    #[tokio::test]
    async fn save_existing_section_replaces_its_status() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_learning_asset(&scope).await;
        let repo = scope.resolve::<dyn RecallCheckpointRepository>().await;
        repo.save(&checkpoint(id, "intro#0", RecallCheckpointStatus::Skipped))
            .await
            .unwrap();

        // Act

        repo.save(&checkpoint(id, "intro#0", RecallCheckpointStatus::Shown))
            .await
            .unwrap();
        let actual = repo.get_all(id).await.unwrap();

        // Assert

        assert_eq!(
            vec![checkpoint(id, "intro#0", RecallCheckpointStatus::Shown)],
            actual
        );
    }
}
