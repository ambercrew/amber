use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::saved_searches::entities::saved_search::SavedSearch;
use crate::saved_searches::entities::saved_search_filter::SavedSearchFilter;
use crate::search::value_objects::search_sort::SearchSort;

#[async_trait]
pub trait SavedSearchService: Send + Sync {
    async fn list_saved_searches(&self) -> Result<Vec<SavedSearch>, RepositoryError>;

    /// Filters are fetched on their own, separately from the saved search's metadata.
    async fn get_saved_search_filters(
        &self,
        id: Uuid,
    ) -> Result<Vec<SavedSearchFilter>, RepositoryError>;

    async fn create_saved_search(
        &self,
        name: String,
        filters: Vec<SavedSearchFilter>,
        sort: Option<SearchSort>,
        columns: Option<Vec<String>>,
    ) -> Result<SavedSearch, RepositoryError>;

    /// Name-only edit; filters, sort and columns are left untouched.
    async fn rename_saved_search(
        &self,
        id: Uuid,
        name: String,
    ) -> Result<SavedSearch, RepositoryError>;

    /// Replaces the filters, sort and columns of an existing saved search; name is left untouched.
    async fn update_saved_search_filters(
        &self,
        id: Uuid,
        filters: Vec<SavedSearchFilter>,
        sort: Option<SearchSort>,
        columns: Option<Vec<String>>,
    ) -> Result<(), RepositoryError>;

    /// Creates a copy named `"{name} (copy)"`, filters, sort and columns included.
    async fn duplicate_saved_search(&self, id: Uuid) -> Result<SavedSearch, RepositoryError>;

    async fn delete_saved_search(&self, id: Uuid) -> Result<(), RepositoryError>;
}
