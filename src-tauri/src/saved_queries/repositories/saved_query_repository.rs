use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::saved_queries::entities::saved_query::SavedQuery;
use crate::saved_queries::entities::saved_query_filter::SavedQueryFilter;

#[async_trait]
pub trait SavedQueryRepository: Send + Sync {
    async fn create(&self, saved_query: &SavedQuery) -> Result<(), RepositoryError>;
    async fn update(&self, saved_query: &SavedQuery) -> Result<(), RepositoryError>;
    async fn delete(&self, id: Uuid) -> Result<(), RepositoryError>;
    async fn get_by_id(&self, id: Uuid) -> Result<SavedQuery, RepositoryError>;
    async fn get_all(&self) -> Result<Vec<SavedQuery>, RepositoryError>;

    async fn get_filters(
        &self,
        saved_query_id: Uuid,
    ) -> Result<Vec<SavedQueryFilter>, RepositoryError>;

    /// Replaces the full ordered list of filters for a saved query.
    async fn replace_filters(
        &self,
        saved_query_id: Uuid,
        filters: &[SavedQueryFilter],
    ) -> Result<(), RepositoryError>;
}
