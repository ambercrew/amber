use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::infrastructure::repositories::sqlite::sqlite_rows::saved_query_filter_row::SavedQueryFilterRow;
use crate::infrastructure::repositories::sqlite::sqlite_rows::saved_query_row::SavedQueryRow;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::saved_queries::entities::saved_query::SavedQuery;
use crate::saved_queries::entities::saved_query_filter::SavedQueryFilter;
use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;

#[derive(ScopeInjectable)]
pub struct SqliteSavedQueryRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl SavedQueryRepository for SqliteSavedQueryRepository {
    async fn create(&self, saved_query: &SavedQuery) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let (sort_column, sort_direction) = sort_columns(saved_query);
        sqlx::query!(
            r#"INSERT INTO saved_searches (id, created_at, modified_at, name, sort_column, sort_direction)
            VALUES ($1, datetime($2), datetime($3), $4, $5, $6)"#,
            saved_query.id.hyphenated(),
            saved_query.created_at,
            saved_query.modified_at,
            saved_query.name,
            sort_column,
            sort_direction,
        )
        .execute(&mut *tx)
        .await?;
        save_columns(tx, saved_query).await
    }

    async fn update(&self, saved_query: &SavedQuery) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let (sort_column, sort_direction) = sort_columns(saved_query);
        sqlx::query!(
            r#"UPDATE saved_searches SET name = $1, sort_column = $2, sort_direction = $3 WHERE id = $4"#,
            saved_query.name,
            sort_column,
            sort_direction,
            saved_query.id.hyphenated(),
        )
        .execute(&mut *tx)
        .await?;
        save_columns(tx, saved_query).await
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

    async fn get_by_id(&self, id: Uuid) -> Result<SavedQuery, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            SavedQueryRow,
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

    async fn get_all(&self) -> Result<Vec<SavedQuery>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            SavedQueryRow,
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

        Ok(rows.into_iter().map(SavedQuery::from).collect())
    }

    async fn get_filters(
        &self,
        saved_query_id: Uuid,
    ) -> Result<Vec<SavedQueryFilter>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            SavedQueryFilterRow,
            r#"SELECT
                position as "index: i64",
                filter
            FROM saved_search_filters
            WHERE saved_search_id = $1
            ORDER BY position ASC"#,
            saved_query_id.hyphenated()
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows
            .into_iter()
            .filter_map(SavedQueryFilterRow::into_filter)
            .collect())
    }

    async fn replace_filters(
        &self,
        saved_query_id: Uuid,
        filters: &[SavedQueryFilter],
    ) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!(
            r#"DELETE FROM saved_search_filters WHERE saved_search_id = $1"#,
            saved_query_id.hyphenated()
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
                saved_query_id.hyphenated(),
                filter.index,
                filter_json,
            )
            .execute(&mut *tx)
            .await?;
        }

        Ok(())
    }
}

/// Where a saved query's columns are kept. Not in its own table, as adding a column there takes a migration,
/// which stops older devices syncing; `get_by_id` and `get_all` spell this name out in SQL.
fn columns_name(id: Uuid) -> String {
    format!("SAVED_SEARCH_COLUMNS:{}", id.hyphenated())
}

async fn save_columns(
    conn: &mut sqlx::SqliteConnection,
    saved_query: &SavedQuery,
) -> Result<(), RepositoryError> {
    let Some(columns) = &saved_query.columns else {
        return Ok(());
    };
    let name = columns_name(saved_query.id);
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

fn sort_columns(saved_query: &SavedQuery) -> (Option<&'static str>, Option<&'static str>) {
    match saved_query.sort {
        Some(sort) => (Some(sort.column.as_str()), Some(sort.direction.as_str())),
        None => (None, None),
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use injector::{injector::Injector, register_scope};

    use crate::saved_queries::entities::saved_query_filter::{
        ElementFilter, StringFilterOperator, TagsFilterOperator,
    };
    use crate::search::value_objects::search_sort::{SearchSort, SearchSortColumn, SortDirection};
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(
            injector,
            dyn SavedQueryRepository,
            SqliteSavedQueryRepository
        );
        injector
    }

    fn make_saved_query() -> SavedQuery {
        let now = Utc::now();
        SavedQuery {
            id: Uuid::new_v4(),
            created_at: now,
            modified_at: now,
            name: "test".into(),
            sort: None,
            columns: None,
        }
    }

    #[tokio::test]
    async fn create_and_get_by_id_valid_saved_query_returns_same_saved_query() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        let saved_query = make_saved_query();

        // Act

        repo.create(&saved_query).await.unwrap();
        let actual = repo.get_by_id(saved_query.id).await.unwrap();

        // Assert

        assert_eq!(saved_query.id, actual.id);
        assert_eq!(saved_query.name, actual.name);
    }

    #[tokio::test]
    async fn get_all_multiple_saved_queries_returns_all_of_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        repo.create(&make_saved_query()).await.unwrap();
        repo.create(&make_saved_query()).await.unwrap();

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
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        let saved_query = make_saved_query();
        repo.create(&saved_query).await.unwrap();
        let filters = vec![
            SavedQueryFilter {
                index: 0,
                filter: ElementFilter::Name {
                    id: Uuid::new_v4(),
                    operator: StringFilterOperator::Contains,
                    value: "x".into(),
                },
            },
            SavedQueryFilter {
                index: 1,
                filter: ElementFilter::Tags {
                    id: Uuid::new_v4(),
                    operator: TagsFilterOperator::IsAnyOf,
                    tags: vec!["y".into()],
                },
            },
        ];

        // Act

        repo.replace_filters(saved_query.id, &filters)
            .await
            .unwrap();
        let actual = repo.get_filters(saved_query.id).await.unwrap();

        // Assert

        assert_eq!(filters, actual);
    }

    #[tokio::test]
    async fn replace_filters_existing_filters_replaces_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        let saved_query = make_saved_query();
        repo.create(&saved_query).await.unwrap();
        repo.replace_filters(
            saved_query.id,
            &[SavedQueryFilter {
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
        let new_filters = vec![SavedQueryFilter {
            index: 0,
            filter: ElementFilter::Tags {
                id: Uuid::new_v4(),
                operator: TagsFilterOperator::IsAnyOf,
                tags: vec!["y".into()],
            },
        }];

        // Act

        repo.replace_filters(saved_query.id, &new_filters)
            .await
            .unwrap();
        let actual = repo.get_filters(saved_query.id).await.unwrap();

        // Assert

        assert_eq!(new_filters, actual);
    }

    #[tokio::test]
    async fn update_saved_query_with_sort_get_by_id_returns_sort() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        let saved_query = make_saved_query();
        repo.create(&saved_query).await.unwrap();
        let sort = SearchSort {
            column: SearchSortColumn::Due,
            direction: SortDirection::Desc,
        };

        // Act

        repo.update(&SavedQuery {
            sort: Some(sort),
            ..saved_query.clone()
        })
        .await
        .unwrap();
        let actual = repo.get_by_id(saved_query.id).await.unwrap();

        // Assert

        assert_eq!(Some(sort), actual.sort);
    }

    #[tokio::test]
    async fn get_by_id_saved_query_without_sort_returns_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        let saved_query = make_saved_query();
        repo.create(&saved_query).await.unwrap();

        // Act

        let actual = repo.get_by_id(saved_query.id).await.unwrap();

        // Assert

        assert_eq!(None, actual.sort);
    }

    #[tokio::test]
    async fn delete_saved_query_with_columns_deletes_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn SavedQueryRepository>().await;
        let saved_query = SavedQuery {
            columns: Some(vec!["status".into()]),
            ..make_saved_query()
        };
        repo.create(&saved_query).await.unwrap();

        // Act

        repo.delete(saved_query.id).await.unwrap();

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
