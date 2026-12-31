use std::collections::HashSet;

use async_trait::async_trait;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::search::value_objects::search_sort::SearchSort;
use crate::search::value_objects::sorted_elements::SortedElements;

#[async_trait]
pub trait SearchService: Send + Sync {
    /// `include_study_profile` also resolves each result's effective study profile.
    async fn search_elements(
        &self,
        filters: Vec<ElementFilter>,
        sort: SearchSort,
        limit: Option<u32>,
        include_study_profile: bool,
    ) -> Result<Vec<ElementSearchResult>, RepositoryError>;

    /// Ids of the live elements in `scope`, or `None` when it matches everything (no filters,
    /// or a deleted saved query).
    async fn scope_matching_ids(
        &self,
        scope: ElementScope,
    ) -> Result<Option<HashSet<ElementId>>, RepositoryError>;

    /// Those of `element_ids` in `scope`, in its order.
    async fn sort_in_scope(
        &self,
        element_ids: &[ElementId],
        scope: ElementScope,
    ) -> Result<SortedElements, RepositoryError>;
}
