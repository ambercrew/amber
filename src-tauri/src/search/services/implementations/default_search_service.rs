use std::collections::HashSet;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;
use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::search::repositories::search_repository::SearchRepository;
use crate::search::services::search_service::SearchService;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(ScopeInjectable)]
pub struct DefaultSearchService {
    saved_query_repository: Arc<dyn SavedQueryRepository>,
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
        let mut filters: Vec<ElementFilter> = match scope {
            ElementScope::SavedQuery(id) => self
                .saved_query_repository
                .get_filters(id)
                .await?
                .into_iter()
                .map(|saved| saved.filter)
                .collect(),
            ElementScope::Custom(filters) => filters,
        };
        // The Browser leaves these out too, so a scope matches what it lists.
        filters.retain(|filter| !filter.is_blank());
        if filters.is_empty() {
            return Ok(None);
        }
        Ok(Some(self.search_repository.matching_ids(&filters).await?))
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::register_scope;
    use uuid::Uuid;

    use super::*;
    use crate::elements::entities::folder::Folder;
    use crate::elements::repositories::folder_repository::FolderRepository;
    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
    use crate::elements::services::priority_service::PriorityService;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::infrastructure::repositories::sqlite::sqlite_folder_repository::SqliteFolderRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_saved_query_repository::SqliteSavedQueryRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_search_repository::SqliteSearchRepository;
    use crate::saved_queries::entities::saved_query_filter::{
        SelectFilterOperator, StringFilterOperator,
    };
    use crate::test_utils::create_test_injector;

    fn blank_filter() -> ElementFilter {
        ElementFilter::ElementType {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsAnyOf,
            types: vec![],
        }
    }

    fn make_folder(name: &str) -> Folder {
        Folder {
            meta: Meta {
                element_id: ElementId::Folder(Uuid::new_v4()),
                name: name.into(),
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
            },
        }
    }

    #[tokio::test]
    async fn scope_matching_ids_blank_filters_are_left_out() {
        // Arrange

        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn SavedQueryRepository,
            SqliteSavedQueryRepository
        );
        register_scope!(injector, dyn SearchRepository, SqliteSearchRepository);
        register_scope!(injector, dyn SearchService, DefaultSearchService);
        let scope = injector.start_scope();
        let folder = make_folder("Rust");
        let folder_id = folder.meta.element_id;
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        let service = scope.resolve::<dyn SearchService>().await;
        let name_filter = ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Contains,
            value: "rust".into(),
        };

        // Act

        let only_blank = service
            .scope_matching_ids(ElementScope::Custom(vec![blank_filter()]))
            .await
            .unwrap();
        let with_name = service
            .scope_matching_ids(ElementScope::Custom(vec![blank_filter(), name_filter]))
            .await
            .unwrap();

        // Assert

        assert_eq!(None, only_blank);
        assert_eq!(Some(HashSet::from([folder_id])), with_name);
    }
}
