use std::collections::HashSet;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_searches::entities::saved_search_filter::ElementFilter;
use crate::saved_searches::repositories::saved_search_repository::SavedSearchRepository;
use crate::saved_searches::value_objects::element_scope::ElementScope;
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::search::repositories::search_repository::SearchRepository;
use crate::search::services::search_service::SearchService;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(ScopeInjectable)]
pub struct DefaultSearchService {
    saved_search_repository: Arc<dyn SavedSearchRepository>,
    search_repository: Arc<dyn SearchRepository>,
}

#[async_trait]
impl SearchService for DefaultSearchService {
    async fn search_elements(
        &self,
        filters: Vec<ElementFilter>,
        sort: SearchSort,
        limit: Option<u32>,
        include_study_profile: bool,
    ) -> Result<Vec<ElementSearchResult>, RepositoryError> {
        let mut results = self.search_repository.search(&filters, sort, limit).await?;
        if include_study_profile {
            let profile_ids = self.search_repository.effective_profile_ids().await?;
            for result in &mut results {
                result.effective_study_profile_id =
                    profile_ids.get(&result.element_id.id()).copied();
            }
        }
        Ok(results)
    }

    async fn scope_matching_ids(
        &self,
        scope: ElementScope,
    ) -> Result<Option<HashSet<ElementId>>, RepositoryError> {
        let filters = match scope {
            ElementScope::SavedSearch(id) => self
                .saved_search_repository
                .get_filters(id)
                .await?
                .into_iter()
                .map(|saved| saved.filter)
                .collect(),
            ElementScope::Custom(filters) => filters,
        };
        if filters.is_empty() {
            return Ok(None);
        }
        Ok(Some(self.search_repository.matching_ids(&filters).await?))
    }
}
