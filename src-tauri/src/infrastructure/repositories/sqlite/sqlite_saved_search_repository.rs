use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::infrastructure::repositories::sqlite::sqlite_rows::saved_search_filter_row::SavedSearchFilterRow;
use crate::infrastructure::repositories::sqlite::sqlite_rows::saved_search_row::SavedSearchRow;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::saved_searches::entities::saved_search::SavedSearch;
use crate::saved_searches::entities::saved_search_filter::SavedSearchFilter;
use crate::saved_searches::repositories::saved_search_repository::SavedSearchRepository;

#[derive(ScopeInjectable)]
pub struct SqliteSavedSearchRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl SavedSearchRepository for SqliteSavedSearchRepository {
    async fn create(&self, saved_search: &SavedSearch) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let (sort_column, sort_direction) = sort_columns(saved_search);
        sqlx::query!(
            r#"INSERT INTO saved_searches (id, created_at, modified_at, name, sort_column, sort_direction)
            VALUES ($1, datetime($2), datetime($3), $4, $5, $6)"#,
            saved_search.id.hyphenated(),
            saved_search.created_at,
            saved_search.modified_at,
            saved_search.name,
            sort_column,
            sort_direction,
        )
        .execute(&mut *tx)
        .await?;
        save_columns(tx, saved_search).await
    }

    async fn update(&self, saved_search: &SavedSearch) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let (sort_column, sort_direction) = sort_columns(saved_search);
        sqlx::query!(
            r#"UPDATE saved_searches SET name = $1, sort_column = $2, sort_direction = $3 WHERE id = $4"#,
            saved_search.name,
            sort_column,
            sort_direction,
            saved_search.id.hyphenated(),
        )
        .execute(&mut *tx)
        .await?;
        save_columns(tx, saved_search).await
    }

    async fn delete(&self, id: Uuid) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"DELETE FROM saved_searches WHERE id = $1"#,
            id.hyphenated()
        )
        .execute(&mut *tx)
        .await?;
        let name = columns_name(id);
        sqlx::query!(r#"DELETE FROM synced_configurations WHERE name = $1"#, name)
            .execute(&mut *tx)
            .await?;
        Ok(())
    }

    async fn get_by_id(&self, id: Uuid) -> Result<SavedSearch, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            SavedSearchRow,
            r#"SELECT
                id as "id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name,
                sort_column,
                sort_direction,
                (SELECT value FROM synced_configurations
                 WHERE name = 'SAVED_SEARCH_COLUMNS:' || saved_searches.id) as "columns?: String"
            FROM saved_searches
            WHERE id = $1"#,
            id.hyphenated()
        )
        .fetch_one(&mut *tx)
        .await?;

        Ok(row.into())
    }

    async fn get_all(&self) -> Result<Vec<SavedSearch>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            SavedSearchRow,
            r#"SELECT
                id as "id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name,
                sort_column,
                sort_direction,
                (SELECT value FROM synced_configurations
                 WHERE name = 'SAVED_SEARCH_COLUMNS:' || saved_searches.id) as "columns?: String"
            FROM saved_searches
            ORDER BY created_at ASC"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(SavedSearch::from).collect())
    }

    async fn get_filters(
        &self,
        saved_search_id: Uuid,
    ) -> Result<Vec<SavedSearchFilter>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            SavedSearchFilterRow,
            r#"SELECT
                position as "index: i64",
                filter
            FROM saved_search_filters
            WHERE saved_search_id = $1
            ORDER BY position ASC"#,
            saved_search_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .filter_map(SavedSearchFilterRow::into_filter)
            .collect())
    }

    async fn replace_filters(
        &self,
        saved_search_id: Uuid,
        filters: &[SavedSearchFilter],
    ) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!(
            r#"DELETE FROM saved_search_filters WHERE saved_search_id = $1"#,
            saved_search_id.hyphenated()
        )
        .execute(&mut *tx)
        .await?;

        for filter in filters {
            let id = Uuid::new_v4();
            let filter_json =
                serde_json::to_string(&filter.filter).expect("Cannot serialize filter");

            sqlx::query!(
                r#"INSERT INTO saved_search_filters (id, saved_search_id, position, filter)
                VALUES ($1, $2, $3, $4)"#,
                id.hyphenated(),
                saved_search_id.hyphenated(),
                filter.index,
                filter_json,
            )
            .execute(&mut *tx)
            .await?;
        }

        Ok(())
    }
}

/// Where a saved search's columns are kept. Not in its own table, as adding a column there takes a migration,
/// which stops older devices syncing; `get_by_id` and `get_all` spell this name out in SQL.
fn columns_name(id: Uuid) -> String {
    format!("SAVED_SEARCH_COLUMNS:{}", id.hyphenated())
}

async fn save_columns(
    conn: &mut sqlx::SqliteConnection,
    saved_search: &SavedSearch,
) -> Result<(), RepositoryError> {
    let Some(columns) = &saved_search.columns else {
        return Ok(());
    };
    let name = columns_name(saved_search.id);
    let value = serde_json::to_string(columns).expect("Cannot serialize columns");
    // Only an actual change is written, so an unchanged value doesn't stage a sync cell.
    sqlx::query!(
        r#"INSERT INTO synced_configurations(name, value) VALUES ($1, $2)
        ON CONFLICT(name) DO UPDATE SET value = excluded.value
        WHERE value IS NOT excluded.value"#,
        name,
        value
    )
    .execute(conn)
    .await?;
    Ok(())
}

fn sort_columns(saved_search: &SavedSearch) -> (Option<&'static str>, Option<&'static str>) {
    match saved_search.sort {
        Some(sort) => (Some(sort.column.as_str()), Some(sort.direction.as_str())),
        None => (None, None),
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use injector::{injector::Injector, register_scope};

    use crate::saved_searches::entities::saved_search_filter::{
        ElementFilter, StringFilterOperator, TagsFilterOperator,
    };
    use crate::search::value_objects::search_sort::{SearchSort, SearchSortColumn, SortDirection};
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(
            injector,
            dyn SavedSearchRepository,
            SqliteSavedSearchRepository
        );
        injector
    }

    fn make_saved_search() -> SavedSearch {
        let now = Utc::now();
        SavedSearch {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: "test".into(),
            sort: None,
            columns: None,
        }
    }

    #[tokio::test]
    async fn create_and_get_by_id_valid_saved_search_returns_same_saved_search() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        let saved_search = make_saved_search();

        // Act

        repo.create(&saved_search).await.unwrap();
        let actual = repo.get_by_id(saved_search.id).await.unwrap();

        // Assert

        assert_eq!(saved_search.id, actual.id);
        assert_eq!(saved_search.name, actual.name);
    }

    #[tokio::test]
    async fn get_all_multiple_saved_searches_returns_all_of_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        repo.create(&make_saved_search()).await.unwrap();
        repo.create(&make_saved_search()).await.unwrap();

        // Act

        let actual = repo.get_all().await.unwrap();

        // Assert

        assert_eq!(2, actual.len());
    }

    #[tokio::test]
    async fn replace_filters_and_get_filters_new_filters_returns_them_in_order() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        let saved_search = make_saved_search();
        repo.create(&saved_search).await.unwrap();
        let filters = vec![
            SavedSearchFilter {
                index: 0,
                filter: ElementFilter::Name {
                    id: Uuid::new_v4(),
                    operator: StringFilterOperator::Contains,
                    value: "x".into(),
                },
            },
            SavedSearchFilter {
                index: 1,
                filter: ElementFilter::Tags {
                    id: Uuid::new_v4(),
                    operator: TagsFilterOperator::IsAnyOf,
                    tags: vec!["y".into()],
                },
            },
        ];

        // Act

        repo.replace_filters(saved_search.id, &filters)
            .await
            .unwrap();
        let actual = repo.get_filters(saved_search.id).await.unwrap();

        // Assert

        assert_eq!(filters, actual);
    }

    #[tokio::test]
    async fn replace_filters_existing_filters_replaces_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        let saved_search = make_saved_search();
        repo.create(&saved_search).await.unwrap();
        repo.replace_filters(
            saved_search.id,
            &[SavedSearchFilter {
                index: 0,
                filter: ElementFilter::Name {
                    id: Uuid::new_v4(),
                    operator: StringFilterOperator::Contains,
                    value: "x".into(),
                },
            }],
        )
        .await
        .unwrap();
        let new_filters = vec![SavedSearchFilter {
            index: 0,
            filter: ElementFilter::Tags {
                id: Uuid::new_v4(),
                operator: TagsFilterOperator::IsAnyOf,
                tags: vec!["y".into()],
            },
        }];

        // Act

        repo.replace_filters(saved_search.id, &new_filters)
            .await
            .unwrap();
        let actual = repo.get_filters(saved_search.id).await.unwrap();

        // Assert

        assert_eq!(new_filters, actual);
    }

    #[tokio::test]
    async fn update_saved_search_with_sort_get_by_id_returns_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        let saved_search = make_saved_search();
        repo.create(&saved_search).await.unwrap();
        let sort = SearchSort {
            column: SearchSortColumn::Due,
            direction: SortDirection::Desc,
        };

        // Act

        repo.update(&SavedSearch {
            sort: Some(sort),
            ..saved_search.clone()
        })
        .await
        .unwrap();
        let actual = repo.get_by_id(saved_search.id).await.unwrap();

        // Assert

        assert_eq!(Some(sort), actual.sort);
    }

    #[tokio::test]
    async fn get_by_id_saved_search_without_sort_returns_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        let saved_search = make_saved_search();
        repo.create(&saved_search).await.unwrap();

        // Act

        let actual = repo.get_by_id(saved_search.id).await.unwrap();

        // Assert

        assert_eq!(None, actual.sort);
    }

    #[tokio::test]
    async fn delete_saved_search_with_columns_deletes_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedSearchRepository>().await;
        let saved_search = SavedSearch {
            columns: Some(vec!["status".into()]),
            ..make_saved_search()
        };
        repo.create(&saved_search).await.unwrap();

        // Act

        repo.delete(saved_search.id).await.unwrap();

        // Assert

        let tx = scope.resolve::<DbTransaction>().await;
        let left: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM synced_configurations WHERE name LIKE 'SAVED_SEARCH_COLUMNS:%'",
        )
        .fetch_one(tx.lock().await.as_mut())
        .await
        .unwrap();
        assert_eq!(0, left);
    }
}
