use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::saved_queries::entities::saved_query::SavedQuery;
use crate::saved_queries::entities::saved_query_filter::SavedQueryFilter;
use crate::search::value_objects::search_sort::SearchSort;

#[async_trait]
pub trait SavedQueryService: Send + Sync {
    async fn list_saved_queries(&self) -> Result<Vec<SavedQuery>, RepositoryError>;

    /// Filters are fetched on their own, separately from the saved query's metadata.
    async fn get_saved_query_filters(
        &self,
        id: Uuid,
    ) -> Result<Vec<SavedQueryFilter>, RepositoryError>;

    async fn create_saved_query(
        &self,
        name: String,
        filters: Vec<SavedQueryFilter>,
        sort: Option<SearchSort>,
        columns: Option<Vec<String>>,
    ) -> Result<SavedQuery, RepositoryError>;

    /// Name-only edit; filters, sort and columns are left untouched.
    async fn rename_saved_query(
        &self,
        id: Uuid,
        name: String,
    ) -> Result<SavedQuery, RepositoryError>;

    /// Replaces the filters, sort and columns of an existing saved query; name is left untouched.
    async fn update_saved_query_filters(
        &self,
        id: Uuid,
        filters: Vec<SavedQueryFilter>,
        sort: Option<SearchSort>,
        columns: Option<Vec<String>>,
    ) -> Result<(), RepositoryError>;

    /// Creates a copy named `"{name} (copy)"`, filters, sort and columns included.
    async fn duplicate_saved_query(&self, id: Uuid) -> Result<SavedQuery, RepositoryError>;

    async fn delete_saved_query(&self, id: Uuid) -> Result<(), RepositoryError>;
}
