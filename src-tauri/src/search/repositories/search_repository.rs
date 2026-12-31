use std::collections::{HashMap, HashSet};

use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::search::value_objects::search_sort::SearchSort;

#[async_trait]
pub trait SearchRepository: Send + Sync {
    /// Live elements matching every one of the given filters, ordered by
    /// `sort` (ties by priority), capped at `limit` if given.
    async fn search(
        &self,
        filters: &[ElementFilter],
        sort: SearchSort,
        limit: Option<u32>,
    ) -> Result<Vec<ElementSearchResult>, RepositoryError>;

    /// Every element's effective study profile, by element id.
    async fn effective_profile_ids(&self) -> Result<HashMap<Uuid, Uuid>, RepositoryError>;

    /// Ids of the live elements matching every filter, skipping sorting, tags and
    /// (unless a priority filter needs it) priority info.
    async fn matching_ids(
        &self,
        filters: &[ElementFilter],
    ) -> Result<HashSet<ElementId>, RepositoryError>;

    /// Those of `element_ids` that are live and match every filter, in `sort`'s order (ties by priority).
    async fn sorted_ids(
        &self,
        element_ids: &[ElementId],
        filters: &[ElementFilter],
        sort: SearchSort,
    ) -> Result<Vec<ElementId>, RepositoryError>;
}
