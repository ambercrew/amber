use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::{
    common::repository_error::RepositoryError,
    infrastructure::value_objects::db_transaction::DbTransaction,
    study::repositories::learning_asset_deferral_repository::LearningAssetDeferralRepository,
};

#[derive(ScopeInjectable)]
pub struct SqliteLearningAssetDeferralRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl LearningAssetDeferralRepository for SqliteLearningAssetDeferralRepository {
    async fn record_deferral(
        &self,
        element_id: Uuid,
        deferred_at: DateTime<Utc>,
    ) -> Result<(), RepositoryError> {
        let element_id = element_id.hyphenated();
        let deferred_at = deferred_at.timestamp_millis();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!(
            r#"INSERT INTO learning_asset_skips(element_id, skipped_at) VALUES ($1, $2)
            ON CONFLICT(element_id) DO UPDATE SET skipped_at = excluded.skipped_at"#,
            element_id,
            deferred_at
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_deferred_since(&self, since: DateTime<Utc>) -> Result<Vec<Uuid>, RepositoryError> {
        let since = since.timestamp_millis();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT element_id as "element_id: uuid::fmt::Hyphenated"
            FROM learning_asset_skips
            WHERE skipped_at >= $1
            ORDER BY skipped_at"#,
            since
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| row.element_id.into_uuid())
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use chrono::Duration;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::value_objects::{
        element_id::ElementId, meta::Meta, name_source::NameSource,
    };
    use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn LearningAssetDeferralRepository,
            SqliteLearningAssetDeferralRepository
        );
        injector
    }

    async fn create_learning_asset_meta(meta_repo: &Arc<dyn MetaRepository>) -> Uuid {
        let id = Uuid::new_v4();
        meta_repo
            .create_meta(&Meta {
                element_id: ElementId::LearningAsset(id),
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
            })
            .await
            .unwrap();
        id
    }

    #[tokio::test]
    async fn get_deferred_since_deferred_before_and_after_returns_later_ones_earliest_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let repo = scope.resolve::<dyn LearningAssetDeferralRepository>().await;
        let (old, later, earlier) = (
            create_learning_asset_meta(&meta_repo).await,
            create_learning_asset_meta(&meta_repo).await,
            create_learning_asset_meta(&meta_repo).await,
        );
        let since = Utc::now();
        repo.record_deferral(old, since - Duration::hours(1))
            .await
            .unwrap();
        repo.record_deferral(later, since + Duration::minutes(2))
            .await
            .unwrap();
        repo.record_deferral(earlier, since + Duration::minutes(1))
            .await
            .unwrap();

        // Act

        let actual = repo.get_deferred_since(since).await.unwrap();

        // Assert

        assert_eq!(vec![earlier, later], actual);
    }

    #[tokio::test]
    async fn record_deferral_deferred_again_replaces_the_earlier_deferral() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let repo = scope.resolve::<dyn LearningAssetDeferralRepository>().await;
        let element = create_learning_asset_meta(&meta_repo).await;
        let since = Utc::now();
        repo.record_deferral(element, since - Duration::days(1))
            .await
            .unwrap();

        // Act

        repo.record_deferral(element, since).await.unwrap();

        // Assert

        assert_eq!(vec![element], repo.get_deferred_since(since).await.unwrap());
    }
}
