use std::sync::Arc;

use async_trait::async_trait;
use chrono::Utc;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::saved_queries::entities::saved_query::SavedQuery;
use crate::saved_queries::entities::saved_query_filter::SavedQueryFilter;
use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;
use crate::saved_queries::services::saved_query_service::SavedQueryService;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(ScopeInjectable)]
pub struct DefaultSavedQueryService {
    saved_query_repository: Arc<dyn SavedQueryRepository>,
}

#[async_trait]
impl SavedQueryService for DefaultSavedQueryService {
    async fn list_saved_queries(&self) -> Result<Vec<SavedQuery>, RepositoryError> {
        self.saved_query_repository.get_all().await
    }

    async fn get_saved_query_filters(
        &self,
        id: Uuid,
    ) -> Result<Vec<SavedQueryFilter>, RepositoryError> {
        self.saved_query_repository.get_filters(id).await
    }

    async fn create_saved_query(
        &self,
        name: String,
        filters: Vec<SavedQueryFilter>,
        sort: Option<SearchSort>,
        columns: Option<Vec<String>>,
    ) -> Result<SavedQuery, RepositoryError> {
        let now = Utc::now();
        let saved_query = SavedQuery {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name,
            sort,
            columns,
        };
        self.saved_query_repository.create(&saved_query).await?;
        self.saved_query_repository
            .replace_filters(saved_query.id, &filters)
            .await?;
        Ok(saved_query)
    }

    async fn rename_saved_query(
        &self,
        id: Uuid,
        name: String,
    ) -> Result<SavedQuery, RepositoryError> {
        let existing = self.saved_query_repository.get_by_id(id).await?;
        let saved_query = SavedQuery { name, ..existing };
        self.saved_query_repository.update(&saved_query).await?;
        Ok(saved_query)
    }

    async fn update_saved_query_filters(
        &self,
        id: Uuid,
        filters: Vec<SavedQueryFilter>,
        sort: Option<SearchSort>,
        columns: Option<Vec<String>>,
    ) -> Result<(), RepositoryError> {
        let existing = self.saved_query_repository.get_by_id(id).await?;
        self.saved_query_repository
            .update(&SavedQuery {
                sort,
                columns,
                ..existing
            })
            .await?;
        self.saved_query_repository
            .replace_filters(id, &filters)
            .await
    }

    async fn duplicate_saved_query(&self, id: Uuid) -> Result<SavedQuery, RepositoryError> {
        let existing = self.saved_query_repository.get_by_id(id).await?;
        let filters = self.saved_query_repository.get_filters(id).await?;
        let now = Utc::now();
        let clone = SavedQuery {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: format!("{} (copy)", existing.name),
            sort: existing.sort,
            columns: existing.columns,
        };
        self.saved_query_repository.create(&clone).await?;
        self.saved_query_repository
            .replace_filters(clone.id, &filters)
            .await?;
        Ok(clone)
    }

    async fn delete_saved_query(&self, id: Uuid) -> Result<(), RepositoryError> {
        self.saved_query_repository.delete(id).await
    }
}

#[cfg(test)]
mod tests {
    use injector::{injector::Injector, register_scope};

    use crate::infrastructure::repositories::sqlite::sqlite_saved_query_repository::SqliteSavedQueryRepository;
    use crate::saved_queries::entities::saved_query_filter::{
        ElementFilter, StringFilterOperator, TagsFilterOperator,
    };
    use crate::search::value_objects::search_sort::{SearchSortColumn, SortDirection};
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(
            injector,
            dyn SavedQueryRepository,
            SqliteSavedQueryRepository
        );
        register_scope!(injector, dyn SavedQueryService, DefaultSavedQueryService);
        injector
    }

    fn make_filters() -> Vec<SavedQueryFilter> {
        vec![SavedQueryFilter {
            index: 0,
            filter: ElementFilter::Name {
                id: Uuid::new_v4(),
                operator: StringFilterOperator::Contains,
                value: "x".into(),
            },
        }]
    }

    #[tokio::test]
    async fn create_saved_query_valid_name_and_filters_returns_new_saved_query() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;

        // Act

        let saved_query = service
            .create_saved_query("Philosophy backlog".into(), make_filters(), None, None)
            .await
            .unwrap();

        // Assert

        assert_eq!("Philosophy backlog", saved_query.name);
    }

    #[tokio::test]
    async fn get_saved_query_filters_existing_saved_query_returns_its_filters() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let filters = make_filters();
        let saved_query = service
            .create_saved_query("Original".into(), filters.clone(), None, None)
            .await
            .unwrap();

        // Act

        let actual = service
            .get_saved_query_filters(saved_query.id)
            .await
            .unwrap();

        // Assert

        assert_eq!(filters, actual);
    }

    #[tokio::test]
    async fn rename_saved_query_existing_saved_query_changes_name_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let filters = make_filters();
        let saved_query = service
            .create_saved_query("Original".into(), filters.clone(), None, None)
            .await
            .unwrap();

        // Act

        let renamed = service
            .rename_saved_query(saved_query.id, "Renamed".into())
            .await
            .unwrap();
        let renamed_filters = service.get_saved_query_filters(renamed.id).await.unwrap();

        // Assert

        assert_eq!("Renamed", renamed.name);
        assert_eq!(filters, renamed_filters);
    }

    #[tokio::test]
    async fn update_saved_query_filters_existing_saved_query_replaces_filters_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let saved_query = service
            .create_saved_query("Original".into(), make_filters(), None, None)
            .await
            .unwrap();
        let new_filters = vec![SavedQueryFilter {
            index: 0,
            filter: ElementFilter::Tags {
                id: Uuid::new_v4(),
                operator: TagsFilterOperator::IsAnyOf,
                tags: vec!["x".into()],
            },
        }];

        // Act

        service
            .update_saved_query_filters(saved_query.id, new_filters.clone(), None, None)
            .await
            .unwrap();
        let actual = service
            .get_saved_query_filters(saved_query.id)
            .await
            .unwrap();

        // Assert

        assert_eq!(new_filters, actual);
    }

    #[tokio::test]
    async fn duplicate_saved_query_existing_saved_query_creates_copy_with_new_id() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let filters = make_filters();
        let saved_query = service
            .create_saved_query("Original".into(), filters.clone(), None, None)
            .await
            .unwrap();

        // Act

        let duplicate = service.duplicate_saved_query(saved_query.id).await.unwrap();
        let duplicate_filters = service.get_saved_query_filters(duplicate.id).await.unwrap();

        // Assert

        assert_ne!(saved_query.id, duplicate.id);
        assert_eq!("Original (copy)", duplicate.name);
        assert_eq!(filters, duplicate_filters);
    }

    #[tokio::test]
    async fn delete_saved_query_existing_saved_query_removes_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let saved_query = service
            .create_saved_query("Original".into(), make_filters(), None, None)
            .await
            .unwrap();

        // Act

        service.delete_saved_query(saved_query.id).await.unwrap();
        let remaining = service.list_saved_queries().await.unwrap();

        // Assert

        assert!(!remaining.iter().any(|s| s.id == saved_query.id));
    }

    fn due_descending() -> SearchSort {
        SearchSort {
            column: SearchSortColumn::Due,
            direction: SortDirection::Desc,
        }
    }

    #[tokio::test]
    async fn create_saved_query_with_sort_lists_it_with_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;

        // Act

        service
            .create_saved_query(
                "Due soon".into(),
                make_filters(),
                Some(due_descending()),
                None,
            )
            .await
            .unwrap();
        let actual = service.list_saved_queries().await.unwrap();

        // Assert

        assert_eq!(Some(due_descending()), actual[0].sort);
    }

    #[tokio::test]
    async fn update_saved_query_filters_new_sort_replaces_sort_and_keeps_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let saved_query = service
            .create_saved_query("Original".into(), make_filters(), None, None)
            .await
            .unwrap();

        // Act

        service
            .update_saved_query_filters(
                saved_query.id,
                make_filters(),
                Some(due_descending()),
                None,
            )
            .await
            .unwrap();
        let actual = service.list_saved_queries().await.unwrap();

        // Assert

        assert_eq!("Original", actual[0].name);
        assert_eq!(Some(due_descending()), actual[0].sort);
    }

    #[tokio::test]
    async fn duplicate_saved_query_with_sort_copies_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let saved_query = service
            .create_saved_query(
                "Original".into(),
                make_filters(),
                Some(due_descending()),
                None,
            )
            .await
            .unwrap();

        // Act

        let duplicate = service.duplicate_saved_query(saved_query.id).await.unwrap();

        // Assert

        assert_eq!(Some(due_descending()), duplicate.sort);
    }

    #[tokio::test]
    async fn rename_saved_query_with_sort_keeps_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let saved_query = service
            .create_saved_query(
                "Original".into(),
                make_filters(),
                Some(due_descending()),
                None,
            )
            .await
            .unwrap();

        // Act

        let renamed = service
            .rename_saved_query(saved_query.id, "Renamed".into())
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(due_descending()), renamed.sort);
    }

    fn columns() -> Option<Vec<String>> {
        Some(vec!["status".into(), "lapses".into()])
    }

    #[tokio::test]
    async fn update_saved_query_filters_new_columns_replaces_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let created = service
            .create_saved_query("Original".into(), make_filters(), None, columns())
            .await
            .unwrap();
        let before = service.list_saved_queries().await.unwrap();

        // Act

        service
            .update_saved_query_filters(created.id, make_filters(), None, Some(vec!["due".into()]))
            .await
            .unwrap();

        // Assert

        let after = service.list_saved_queries().await.unwrap();
        assert_eq!(columns(), before[0].columns);
        assert_eq!(Some(vec!["due".to_string()]), after[0].columns);
    }

    #[tokio::test]
    async fn duplicate_and_rename_with_columns_keep_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn SavedQueryService>().await;
        let created = service
            .create_saved_query("Original".into(), make_filters(), None, columns())
            .await
            .unwrap();

        // Act

        service.duplicate_saved_query(created.id).await.unwrap();
        service
            .rename_saved_query(created.id, "Renamed".into())
            .await
            .unwrap();

        // Assert

        let actual = service.list_saved_queries().await.unwrap();
        assert_eq!(2, actual.len());
        assert!(actual.iter().all(|query| query.columns == columns()));
    }
}
