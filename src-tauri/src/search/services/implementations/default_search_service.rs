use std::collections::HashSet;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;
use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::search::repositories::search_repository::SearchRepository;
use crate::search::services::search_service::SearchService;
use crate::search::value_objects::search_sort::SearchSort;
use crate::search::value_objects::sorted_elements::SortedElements;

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
        let filters = self.scope_filters(scope).await?;
        if filters.is_empty() {
            return Ok(None);
        }
        Ok(Some(self.search_repository.matching_ids(&filters).await?))
    }

    async fn sort_in_scope(
        &self,
        element_ids: &[ElementId],
        scope: ElementScope,
    ) -> Result<SortedElements, RepositoryError> {
        let sort = match &scope {
            ElementScope::SavedQuery(id) => self.saved_query_sort(*id).await?,
            ElementScope::Custom { sort, .. } => *sort,
        };
        let filters = self.scope_filters(scope).await?;
        let element_ids = self
            .search_repository
            .sorted_ids(
                element_ids,
                &filters,
                sort.unwrap_or(SearchSort::RECENTLY_MODIFIED),
            )
            .await?;
        Ok(SortedElements { element_ids, sort })
    }
}

impl DefaultSearchService {
    /// Without the blank ones, which the Browser leaves out too, so a scope matches what it lists.
    async fn scope_filters(
        &self,
        scope: ElementScope,
    ) -> Result<Vec<ElementFilter>, RepositoryError> {
        let mut filters: Vec<ElementFilter> = match scope {
            ElementScope::SavedQuery(id) => self
                .saved_query_repository
                .get_filters(id)
                .await?
                .into_iter()
                .map(|saved| saved.filter)
                .collect(),
            ElementScope::Custom { filters, .. } => filters,
        };
        filters.retain(|filter| !filter.is_blank());
        Ok(filters)
    }

    /// By name for a saved query from before sorting existed, as the Browser shows it; `None` for a deleted one.
    async fn saved_query_sort(&self, id: Uuid) -> Result<Option<SearchSort>, RepositoryError> {
        match self.saved_query_repository.get_by_id(id).await {
            Ok(saved_query) => Ok(Some(saved_query.sort.unwrap_or_default())),
            Err(RepositoryError::NotFound(_)) => Ok(None),
            Err(err) => Err(err),
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::injector::Injector;
    use injector::register_scope;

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
    use crate::saved_queries::entities::saved_query::SavedQuery;
    use crate::saved_queries::entities::saved_query_filter::{
        SelectFilterOperator, StringFilterOperator,
    };
    use crate::search::value_objects::search_sort::{SearchSortColumn, SortDirection};
    use crate::test_utils::create_test_injector;

    async fn initialize_test_injector() -> Injector {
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
        injector
    }

    fn custom_scope(filters: Vec<ElementFilter>, sort: Option<SearchSort>) -> ElementScope {
        ElementScope::Custom { filters, sort }
    }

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

        let injector = initialize_test_injector().await;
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
            .scope_matching_ids(custom_scope(vec![blank_filter()], None))
            .await
            .unwrap();
        let with_name = service
            .scope_matching_ids(custom_scope(vec![blank_filter(), name_filter], None))
            .await
            .unwrap();

        // Assert

        assert_eq!(None, only_blank);
        assert_eq!(Some(HashSet::from([folder_id])), with_name);
    }

    fn make_saved_query(sort: Option<SearchSort>) -> SavedQuery {
        SavedQuery {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            modified_at: Utc::now(),
            name: "Backwards".into(),
            sort,
            columns: None,
        }
    }

    #[tokio::test]
    async fn sort_in_scope_with_a_sort_returns_only_given_ids_in_that_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let saved_query_repository = scope.resolve::<dyn SavedQueryRepository>().await;
        let service = scope.resolve::<dyn SearchService>().await;
        let (a, b, c) = (make_folder("A"), make_folder("B"), make_folder("C"));
        let (a_id, b_id) = (a.meta.element_id, b.meta.element_id);
        for folder in [a, b, c] {
            folder_repository.create(folder).await.unwrap();
        }
        let sort = Some(SearchSort {
            column: SearchSortColumn::Name,
            direction: SortDirection::Desc,
        });
        let saved_query = make_saved_query(sort);
        saved_query_repository.create(&saved_query).await.unwrap();

        // Act

        let custom = service
            .sort_in_scope(&[a_id, b_id], custom_scope(vec![], sort))
            .await
            .unwrap();
        let saved = service
            .sort_in_scope(&[a_id, b_id], ElementScope::SavedQuery(saved_query.id))
            .await
            .unwrap();

        // Assert

        let expected = SortedElements {
            element_ids: vec![b_id, a_id],
            sort,
        };
        assert_eq!(expected, custom);
        assert_eq!(expected, saved);
    }

    #[tokio::test]
    async fn sort_in_scope_without_a_sort_returns_most_recently_modified_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let service = scope.resolve::<dyn SearchService>().await;
        let mut older = make_folder("A");
        older.meta.modified_at -= chrono::Duration::days(1);
        let newer = make_folder("B");
        let (older_id, newer_id) = (older.meta.element_id, newer.meta.element_id);
        folder_repository.create(older).await.unwrap();
        folder_repository.create(newer).await.unwrap();

        // Act

        let filterless = service
            .sort_in_scope(&[older_id, newer_id], custom_scope(vec![], None))
            .await
            .unwrap();
        let deleted_saved_query = service
            .sort_in_scope(
                &[older_id, newer_id],
                ElementScope::SavedQuery(Uuid::new_v4()),
            )
            .await
            .unwrap();

        // Assert

        let expected = SortedElements {
            element_ids: vec![newer_id, older_id],
            sort: None,
        };
        assert_eq!(expected, filterless);
        assert_eq!(expected, deleted_saved_query);
    }

    #[tokio::test]
    async fn sort_in_scope_saved_query_without_a_sort_returns_ids_by_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let saved_query_repository = scope.resolve::<dyn SavedQueryRepository>().await;
        let service = scope.resolve::<dyn SearchService>().await;
        let mut a = make_folder("A");
        a.meta.modified_at -= chrono::Duration::days(1);
        let b = make_folder("B");
        let (a_id, b_id) = (a.meta.element_id, b.meta.element_id);
        folder_repository.create(a).await.unwrap();
        folder_repository.create(b).await.unwrap();
        let saved_query = make_saved_query(None);
        saved_query_repository.create(&saved_query).await.unwrap();

        // Act

        let actual = service
            .sort_in_scope(&[b_id, a_id], ElementScope::SavedQuery(saved_query.id))
            .await
            .unwrap();

        // Assert

        assert_eq!(
            SortedElements {
                element_ids: vec![a_id, b_id],
                sort: Some(SearchSort::default()),
            },
            actual
        );
    }
}
