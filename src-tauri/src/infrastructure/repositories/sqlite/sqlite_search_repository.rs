use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use sqlx::{QueryBuilder, Sqlite};
use uuid::Uuid;
use uuid::fmt::Hyphenated;

use crate::common::repository_error::RepositoryError;
use crate::elements::extensions::into_element_id_ext::IntoElementIdExt;
use crate::elements::services::priority_service::{PriorityError, PriorityInfo, PriorityService};
use crate::elements::value_objects::element_id::ElementId;
use crate::infrastructure::repositories::sqlite::escape_like::escape_like;
use crate::infrastructure::repositories::sqlite::ids_json::ids_json;
use crate::infrastructure::repositories::sqlite::json_rows::parse_json_rows;
use crate::infrastructure::repositories::sqlite::sqlite_rows::search_row::SearchRow;
use crate::infrastructure::repositories::sqlite::text_prefilter::TextPrefilter;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::saved_queries::entities::saved_query_filter::{
    ContentFilterOperator, DateFilterOperator, DescendantFilterOperator, ElementFilter,
    ElementNodeType, RangeFilterOperator, SelectFilterOperator, StringFilterOperator,
};
use crate::search::entities::element_search_result::ElementSearchResult;
use crate::search::repositories::search_repository::SearchRepository;
use crate::search::utils::text_matches::find_matches;
use crate::search::value_objects::search_sort::{SearchSort, SearchSortColumn, SortDirection};

#[derive(ScopeInjectable)]
pub struct SqliteSearchRepository {
    tx: Arc<DbTransaction>,
    priority_service: Arc<dyn PriorityService>,
}

#[async_trait]
impl SearchRepository for SqliteSearchRepository {
    async fn search(
        &self,
        filters: &[ElementFilter],
        sort: SearchSort,
        limit: Option<u32>,
    ) -> Result<Vec<ElementSearchResult>, RepositoryError> {
        let content_matches = self.content_matches(filters).await?;
        let mut query_builder = filtered_query(filters, &content_matches, sort_join(sort.column));

        query_builder.push(" ORDER BY ");
        if sort.column == SearchSortColumn::NameMatch {
            push_name_match_rank(&mut query_builder, filters);
        }
        query_builder.push(order_by_clause(sort));

        // The priority filter runs in memory below, so a SQL LIMIT would cut
        // rows before it; in that case the limit is applied after filtering.
        if let (Some(limit), false) = (limit, has_priority_filter(filters)) {
            query_builder.push(" LIMIT ");
            query_builder.push_bind(limit as i64);
        }

        // The lock is scoped to this block and released before consulting
        // priority_service below, which locks the same transaction internally.
        let (rows, mut tags_by_element_id) = {
            let mut tx = self.tx.lock().await;
            let conn = tx.as_mut();

            let rows = fetch_rows(&mut *conn, query_builder).await?;

            let element_ids: Vec<Uuid> = rows.iter().map(|row| row.element_id).collect();
            let tags_by_element_id = fetch_tag_names(conn, &element_ids).await?;

            (rows, tags_by_element_id)
        };

        let element_ids: Vec<_> = rows
            .iter()
            .map(|row| (row.element_id, row.element_type.clone()).into_element_id())
            .collect();
        let mut priority_by_element_id = self.priority_info_batch(&element_ids).await?;

        let mut results = Vec::with_capacity(rows.len());
        for (row, element_id) in rows.into_iter().zip(element_ids) {
            let priority = priority_by_element_id
                .remove(&element_id)
                .unwrap_or(PriorityInfo {
                    position: 0,
                    total: 0,
                    percentile: 0.0,
                });
            results.push(ElementSearchResult {
                tags: tags_by_element_id
                    .remove(&row.element_id)
                    .unwrap_or_default(),
                element_id,
                name: row.name,
                priority,
                due: row.due,
                status: row.status,
                created_at: row.created_at,
                modified_at: row.modified_at,
                last_reviewed: row.last_reviewed,
                lapses: row.lapses,
                bibliographical_source_id: row.bibliographical_source_id,
                effective_study_profile_id: None,
            });
        }

        results.retain(|result| within_priority_filters(filters, result.priority.percentile));

        if let Some(limit) = limit {
            results.truncate(limit as usize);
        }

        Ok(results)
    }

    async fn effective_profile_ids(&self) -> Result<HashMap<Uuid, Uuid>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let rows: String = QueryBuilder::<Sqlite>::new(format!(
            "SELECT json_group_array(json_array(element_id, profile_id)) \
             FROM ({EFFECTIVE_PROFILES}) WHERE profile_id IS NOT NULL"
        ))
        .build_query_scalar()
        .fetch_one(tx.as_mut())
        .await?;
        let rows: Vec<(Uuid, Uuid)> = parse_json_rows(&rows)?;
        Ok(rows.into_iter().collect())
    }

    async fn matching_ids(
        &self,
        filters: &[ElementFilter],
    ) -> Result<HashSet<ElementId>, RepositoryError> {
        let content_matches = self.content_matches(filters).await?;
        let query_builder = filtered_query(filters, &content_matches, None);
        let ids = self.fetch_ids(query_builder, filters).await?;
        Ok(ids.into_iter().collect())
    }

    async fn sorted_ids(
        &self,
        element_ids: &[ElementId],
        filters: &[ElementFilter],
        sort: SearchSort,
    ) -> Result<Vec<ElementId>, RepositoryError> {
        let content_matches = self.content_matches(filters).await?;
        let mut query_builder = filtered_query(filters, &content_matches, sort_join(sort.column));
        query_builder.push(" AND m.element_id IN (SELECT value FROM json_each(");
        query_builder.push_bind(ids_json(element_ids.iter().map(ElementId::id)));
        query_builder.push(")) ORDER BY ");
        query_builder.push(order_by_clause(sort));
        self.fetch_ids(query_builder, filters).await
    }
}

/// The ids of the elements whose text holds each content filter's value, by that value, as `ids_json`.
type ContentMatches = HashMap<String, String>;

impl SqliteSearchRepository {
    /// Runs a `filtered_query` made with `filters`, whose priority ones it applies, keeping its order.
    async fn fetch_ids(
        &self,
        query_builder: QueryBuilder<Sqlite>,
        filters: &[ElementFilter],
    ) -> Result<Vec<ElementId>, RepositoryError> {
        let rows = {
            let mut tx = self.tx.lock().await;
            fetch_rows(tx.as_mut(), query_builder).await?
        };
        let element_ids: Vec<ElementId> = rows
            .into_iter()
            .map(|row| (row.element_id, row.element_type).into_element_id())
            .collect();

        if !has_priority_filter(filters) {
            return Ok(element_ids);
        }
        let priority_by_element_id = self.priority_info_batch(&element_ids).await?;
        Ok(element_ids
            .into_iter()
            .filter(|element_id| {
                let percentile = priority_by_element_id
                    .get(element_id)
                    .map_or(0.0, |priority| priority.percentile);
                within_priority_filters(filters, percentile)
            })
            .collect())
    }

    /// Looked up before the search, as SQLite alone can't match text the way the global search does.
    async fn content_matches(
        &self,
        filters: &[ElementFilter],
    ) -> Result<ContentMatches, RepositoryError> {
        let mut matches = ContentMatches::new();
        for filter in filters {
            let ElementFilter::Content { value, .. } = filter else {
                continue;
            };
            if value.trim().is_empty() || matches.contains_key(value) {
                continue;
            }
            let ids = {
                let mut tx = self.tx.lock().await;
                ids_with_text(tx.as_mut(), value).await?
            };
            matches.insert(value.clone(), ids_json(ids));
        }
        Ok(matches)
    }

    async fn priority_info_batch(
        &self,
        element_ids: &[ElementId],
    ) -> Result<HashMap<ElementId, PriorityInfo>, RepositoryError> {
        self.priority_service
            .get_priority_info_batch(element_ids)
            .await
            .map_err(|err| match err {
                PriorityError::Repository(err) => err,
                PriorityError::PriorityExhausted | PriorityError::RangeTooNarrow => {
                    RepositoryError::QueryFailed(Box::new(err))
                }
            })
    }
}

/// Elements whose text holds `value`, ignoring case as `find_matches` does.
async fn ids_with_text(
    conn: &mut sqlx::SqliteConnection,
    value: &str,
) -> Result<HashSet<Uuid>, RepositoryError> {
    let prefilter = TextPrefilter::new(value, false);
    let pattern = format!("%{}%", escape_like(value));
    let mut query_builder: QueryBuilder<Sqlite> =
        QueryBuilder::new("SELECT json_group_array(json_array(id, unsure)) FROM (");
    for (index, (table, id_column, column)) in [
        ("learning_asset_splits", "learning_asset_id", "content_text"),
        ("extracts", "id", "content_text"),
        ("cards", "id", "front_text"),
        ("cards", "id", "back_text"),
    ]
    .into_iter()
    .enumerate()
    {
        if index > 0 {
            query_builder.push(" UNION ALL ");
        }
        // Only a text `LIKE` can't settle, for its non-ASCII letters, is read to match it exactly.
        query_builder.push(format!(
            "SELECT {id_column} AS id, CASE WHEN {column} LIKE "
        ));
        query_builder.push_bind(pattern.clone());
        query_builder.push(format!(
            " ESCAPE '\\' THEN NULL ELSE {column} END AS unsure FROM {table}"
        ));
        prefilter.push(&mut query_builder, column);
    }
    query_builder.push(")");

    let rows: String = query_builder.build_query_scalar().fetch_one(conn).await?;
    let rows: Vec<(Uuid, Option<String>)> = parse_json_rows(&rows)?;
    Ok(rows
        .into_iter()
        .filter(|(_, unsure)| {
            unsure
                .as_ref()
                .is_none_or(|text| !find_matches(text, value, false).is_empty())
        })
        .map(|(id, _)| id)
        .collect())
}

/// Runs a `filtered_query`, whose subquery this closes; the aggregate keeps the subquery's order.
async fn fetch_rows(
    conn: &mut sqlx::SqliteConnection,
    mut query_builder: QueryBuilder<Sqlite>,
) -> Result<Vec<SearchRow>, RepositoryError> {
    query_builder.push(")");
    let rows: String = query_builder.build_query_scalar().fetch_one(conn).await?;
    parse_json_rows(&rows)
}

/// Live elements matching every filter except priority, which needs computed percentiles. Left open for an
/// ORDER BY and a LIMIT, then run by `fetch_rows`. `sort_join` joins what the ORDER BY needs beyond the row.
fn filtered_query(
    filters: &[ElementFilter],
    content_matches: &ContentMatches,
    sort_join: Option<String>,
) -> QueryBuilder<Sqlite> {
    let mut query_builder: QueryBuilder<Sqlite> = QueryBuilder::new(format!(
        r#"SELECT json_group_array(json_array(
                element_id, element_type, name, strftime('%Y-%m-%dT%H:%M:%fZ', due), status,
                strftime('%Y-%m-%dT%H:%M:%fZ', created_at), strftime('%Y-%m-%dT%H:%M:%fZ', modified_at),
                strftime('%Y-%m-%dT%H:%M:%fZ', last_reviewed), lapses, bibliographical_source_id
            )) FROM (SELECT
                m.element_id as "element_id",
                m.element_type as "element_type",
                m.name as "name",
                {DUE_EXPR} as "due",
                {STATUS_EXPR} as "status",
                m.created_at as "created_at",
                m.modified_at as "modified_at",
                {LAST_REVIEWED_EXPR} as "last_reviewed",
                cr.lapses as "lapses",
                m.bibliographical_source_id as "bibliographical_source_id"
            FROM meta m
            LEFT JOIN card_reviews cr ON cr.card_id = m.element_id AND m.element_type = 'card'
            LEFT JOIN learning_asset_reviews lar ON lar.element_id = m.element_id AND m.element_type IN ('learning_asset', 'extract')
            {}
            WHERE m.trashed_at IS NULL"#,
        sort_join.unwrap_or_default()
    ));

    for filter in filters {
        query_builder.push(" AND (");
        push_filter_clause(&mut query_builder, filter, content_matches);
        query_builder.push(")");
    }

    query_builder
}

/// An element's `ElementStatus` as text; folders have none, so the status filter excludes them.
const STATUS_EXPR: &str = "CASE WHEN m.element_type = 'folder' THEN NULL \
     WHEN lar.finished_at IS NOT NULL THEN 'finished' \
     WHEN m.suspended = 1 THEN 'suspended' ELSE 'active' END";

/// A finished element keeps its last due date, but is never due again.
const DUE_EXPR: &str = "CASE WHEN lar.finished_at IS NULL THEN COALESCE(cr.due, lar.due) END";

const LAST_REVIEWED_EXPR: &str = "COALESCE(cr.last_reviewed, lar.last_reviewed)";

/// The join behind `sorted_by`'s ORDER BY, for the columns that show another table's name.
fn sort_join(sorted_by: SearchSortColumn) -> Option<String> {
    match sorted_by {
        SearchSortColumn::StudyProfile => Some(format!(
            "LEFT JOIN ({EFFECTIVE_PROFILES}) ep ON ep.element_id = m.element_id \
             LEFT JOIN study_profiles sorted ON sorted.id = ep.profile_id"
        )),
        SearchSortColumn::Source => Some(
            "LEFT JOIN bibliographical_sources sorted ON sorted.id = m.bibliographical_source_id"
                .into(),
        ),
        _ => None,
    }
}

fn has_priority_filter(filters: &[ElementFilter]) -> bool {
    filters
        .iter()
        .any(|filter| matches!(filter, ElementFilter::Priority { .. }))
}

fn within_priority_filters(filters: &[ElementFilter], percentile: f64) -> bool {
    filters.iter().all(|filter| match filter {
        ElementFilter::Priority {
            operator, min, max, ..
        } => {
            let within = percentile >= *min as f64 && percentile <= *max as f64;
            within == (*operator == RangeFilterOperator::Between)
        }
        _ => true,
    })
}

fn order_by_clause(sort: SearchSort) -> String {
    let direction = match sort.direction {
        SortDirection::Asc => "ASC",
        SortDirection::Desc => "DESC",
    };
    match sort.column {
        // Best matches come first through `push_name_match_rank`, whatever the direction.
        SearchSortColumn::NameMatch => "m.priority".into(),
        SearchSortColumn::Priority => format!("m.priority {direction}"),
        SearchSortColumn::Name => format!("m.name COLLATE NOCASE {direction}, m.priority"),
        // Alphabetical by the label the UI shows: Card, Extract, Folder, Learning Asset.
        SearchSortColumn::Type => format!(
            "CASE m.element_type WHEN 'card' THEN 0 WHEN 'extract' THEN 1 \
             WHEN 'folder' THEN 2 ELSE 3 END {direction}, m.priority"
        ),
        SearchSortColumn::Due => nulls_last(&format!("({DUE_EXPR})"), direction),
        // The stored texts sort like their labels: Active, Finished, Suspended.
        SearchSortColumn::Status => nulls_last(&format!("({STATUS_EXPR})"), direction),
        SearchSortColumn::Created => format!("datetime(m.created_at) {direction}, m.priority"),
        SearchSortColumn::Modified => format!("datetime(m.modified_at) {direction}, m.priority"),
        SearchSortColumn::LastReviewed => {
            nulls_last(&format!("datetime({LAST_REVIEWED_EXPR})"), direction)
        }
        SearchSortColumn::Lapses => nulls_last("cr.lapses", direction),
        SearchSortColumn::StudyProfile => nulls_last("sorted.name COLLATE NOCASE", direction),
        SearchSortColumn::Source => nulls_last("sorted.title COLLATE NOCASE", direction),
    }
}

/// Puts names equal to the searched text first, then those starting with it.
fn push_name_match_rank(query_builder: &mut QueryBuilder<Sqlite>, filters: &[ElementFilter]) {
    let searched = filters.iter().find_map(|filter| match filter {
        ElementFilter::Name {
            operator: StringFilterOperator::Contains,
            value,
            ..
        } if !value.is_empty() => Some(escape_like(value)),
        _ => None,
    });
    let Some(searched) = searched else { return };

    query_builder.push("CASE WHEN LOWER(m.name) LIKE LOWER(");
    query_builder.push_bind(searched.clone());
    query_builder.push(") ESCAPE '\\' THEN 0 WHEN LOWER(m.name) LIKE LOWER(");
    query_builder.push_bind(format!("{searched}%"));
    query_builder.push(") ESCAPE '\\' THEN 1 ELSE 2 END, ");
}

/// Elements without a value go last in either direction.
fn nulls_last(expr: &str, direction: &str) -> String {
    format!("{expr} IS NULL, {expr} {direction}, m.priority")
}

async fn fetch_tag_names(
    conn: &mut sqlx::SqliteConnection,
    element_ids: &[Uuid],
) -> Result<HashMap<Uuid, Vec<String>>, RepositoryError> {
    let ids = ids_json(element_ids.iter().copied());
    let rows = sqlx::query_scalar!(
        r#"SELECT json_group_array(json_array(element_id, tag_id)) as "rows!: String"
           FROM (
               SELECT element_id, tag_id
               FROM element_tags
               WHERE element_id IN (SELECT value FROM json_each($1))
               ORDER BY element_id, sort_index
           )"#,
        ids
    )
    .fetch_one(conn)
    .await?;
    let rows: Vec<(Uuid, String)> = parse_json_rows(&rows)?;

    let mut tags_by_element_id: HashMap<Uuid, Vec<String>> = HashMap::new();
    for (element_id, tag) in rows {
        tags_by_element_id.entry(element_id).or_default().push(tag);
    }
    Ok(tags_by_element_id)
}

fn push_filter_clause(
    query_builder: &mut QueryBuilder<Sqlite>,
    filter: &ElementFilter,
    content_matches: &ContentMatches,
) {
    match filter {
        ElementFilter::Name {
            operator, value, ..
        } => {
            let excludes = matches!(
                operator,
                StringFilterOperator::DoesNotContain | StringFilterOperator::DoesNotEqual
            );
            // Every name contains nothing, so a filter not filled in yet would exclude them all.
            if excludes && value.is_empty() {
                query_builder.push("1 = 1");
                return;
            }
            let pattern = match operator {
                StringFilterOperator::Contains | StringFilterOperator::DoesNotContain => {
                    format!("%{}%", escape_like(value))
                }
                StringFilterOperator::Equals | StringFilterOperator::DoesNotEqual => {
                    escape_like(value)
                }
                StringFilterOperator::StartsWith => format!("{}%", escape_like(value)),
                StringFilterOperator::EndsWith => format!("%{}", escape_like(value)),
            };
            query_builder.push(if excludes {
                "LOWER(m.name) NOT LIKE LOWER("
            } else {
                "LOWER(m.name) LIKE LOWER("
            });
            query_builder.push_bind(pattern);
            query_builder.push(") ESCAPE '\\'");
        }
        ElementFilter::Content {
            operator, value, ..
        } => {
            // Not filled in yet.
            let Some(ids) = content_matches.get(value) else {
                query_builder.push("1 = 1");
                return;
            };
            query_builder.push(match operator {
                ContentFilterOperator::Contains => "m.element_id IN (SELECT value FROM json_each(",
                // Folders and PDFs have no stored text, so nothing is known not to be in it.
                ContentFilterOperator::DoesNotContain => {
                    "(m.element_type IN ('extract', 'card') OR EXISTS (\
                     SELECT 1 FROM learning_asset_splits s WHERE s.learning_asset_id = m.element_id)) \
                     AND m.element_id NOT IN (SELECT value FROM json_each("
                }
            });
            query_builder.push_bind(ids.clone());
            query_builder.push("))");
        }
        ElementFilter::Tags { operator, tags, .. } => {
            use crate::saved_queries::entities::saved_query_filter::TagsFilterOperator;
            if tags.is_empty() {
                query_builder.push(match operator {
                    TagsFilterOperator::IsNoneOf => "1 = 1",
                    _ => "1 = 0",
                });
                return;
            }
            match operator {
                TagsFilterOperator::IsAnyOf => {
                    query_builder.push(
                        "m.element_id IN (SELECT element_id FROM element_tags WHERE tag_id IN (",
                    );
                    push_in_list(query_builder, tags);
                    query_builder.push("))");
                }
                TagsFilterOperator::IsNoneOf => {
                    query_builder.push("m.element_id NOT IN (SELECT element_id FROM element_tags WHERE tag_id IN (");
                    push_in_list(query_builder, tags);
                    query_builder.push("))");
                }
                TagsFilterOperator::IsAllOf => {
                    query_builder.push(
                        "m.element_id IN (SELECT element_id FROM element_tags WHERE tag_id IN (",
                    );
                    push_in_list(query_builder, tags);
                    query_builder.push(") GROUP BY element_id HAVING COUNT(DISTINCT tag_id) = ");
                    query_builder.push_bind(tags.len() as i64);
                    query_builder.push(")");
                }
            }
        }
        ElementFilter::DueDate {
            operator,
            days,
            from,
            to,
            ..
        } => push_date_clause(
            query_builder,
            &format!("({DUE_EXPR})"),
            DateDirection::Future,
            operator,
            days,
            from,
            to,
        ),
        ElementFilter::CreatedDate {
            operator,
            days,
            from,
            to,
            ..
        } => push_date_clause(
            query_builder,
            "m.created_at",
            DateDirection::Past,
            operator,
            days,
            from,
            to,
        ),
        ElementFilter::ModifiedDate {
            operator,
            days,
            from,
            to,
            ..
        } => push_date_clause(
            query_builder,
            "m.modified_at",
            DateDirection::Past,
            operator,
            days,
            from,
            to,
        ),
        ElementFilter::LastReviewedDate {
            operator,
            days,
            from,
            to,
            ..
        } => push_date_clause(
            query_builder,
            LAST_REVIEWED_EXPR,
            DateDirection::Past,
            operator,
            days,
            from,
            to,
        ),
        ElementFilter::ReviewedDate {
            operator,
            days,
            from,
            to,
            ..
        } => push_reviewed_date_clause(query_builder, operator, days, from, to),
        ElementFilter::Lapses {
            operator, min, max, ..
        } => {
            // Only cards have lapses, so an open range doesn't match the other elements.
            let (below, joiner, above) = match operator {
                RangeFilterOperator::Between => ("cr.lapses >= ", " AND ", "cr.lapses <= "),
                RangeFilterOperator::Outside => ("cr.lapses < ", " OR ", "cr.lapses > "),
            };
            query_builder.push(below);
            query_builder.push_bind(*min);
            if let Some(max) = max {
                query_builder.push(joiner);
                query_builder.push(above);
                query_builder.push_bind(*max);
            }
        }
        ElementFilter::BibliographicalSource {
            operator,
            source_ids,
            ..
        } => push_select_clause(
            query_builder,
            "m.bibliographical_source_id",
            operator,
            source_ids,
        ),
        ElementFilter::ElementType {
            operator, types, ..
        } => {
            let type_strings: Vec<String> = types.iter().map(element_type_string).collect();
            push_select_clause_str(query_builder, "m.element_type", operator, &type_strings);
        }
        ElementFilter::CardType {
            operator, types, ..
        } => {
            let type_strings: Vec<String> = types.iter().map(|t| t.as_str().into()).collect();
            // Only cards have one, so excluding a type doesn't match the other elements.
            query_builder.push("m.element_type = 'card' AND ");
            push_select_clause_str(
                query_builder,
                "(SELECT coalesce(c.type, 'basic') FROM cards c WHERE c.id = m.element_id)",
                operator,
                &type_strings,
            );
        }
        ElementFilter::Priority { .. } => {
            // Applied in-memory after the query, since it depends on the
            // computed position/total which can't be referenced from WHERE.
            query_builder.push("1 = 1");
        }
        ElementFilter::StudyProfile {
            operator,
            profile_ids,
            ..
        } => push_study_profile_clause(query_builder, operator, profile_ids),
        ElementFilter::DescendantOf {
            operator, ancestor, ..
        } => {
            let Some(ancestor) = ancestor else {
                query_builder.push("1 = 1");
                return;
            };
            query_builder.push(match operator {
                DescendantFilterOperator::Is | DescendantFilterOperator::IsOrSelf => {
                    "m.element_id IN ("
                }
                DescendantFilterOperator::IsNot => "m.element_id NOT IN (",
            });
            // The subtree starts at the ancestor itself or at its children.
            let seed_column = match operator {
                DescendantFilterOperator::IsOrSelf => "element_id",
                DescendantFilterOperator::Is | DescendantFilterOperator::IsNot => "parent_id",
            };
            query_builder.push(format!(
                "WITH RECURSIVE subtree(element_id) AS (SELECT element_id FROM meta WHERE {seed_column} = "
            ));
            query_builder.push_bind(ancestor.id().hyphenated());
            query_builder.push(
                " UNION SELECT c.element_id FROM meta c JOIN subtree s ON c.parent_id = s.element_id) SELECT element_id FROM subtree)",
            );
        }
        ElementFilter::Status {
            operator, statuses, ..
        } => {
            let status_strings: Vec<String> = statuses
                .iter()
                .map(|status| status.as_str().to_string())
                .collect();
            // Also keeps folders out when an empty list short-circuits to `1 = 1`.
            query_builder.push("m.element_type != 'folder' AND ");
            push_select_clause_str(query_builder, STATUS_EXPR, operator, &status_strings);
        }
    }
}

/// Each element's effective profile, as `ProfileResolutionService` resolves it: its own, else its
/// nearest ancestor's, else the default (else oldest). One walk down the tree, not one per row.
const EFFECTIVE_PROFILES: &str = "WITH RECURSIVE effective(element_id, profile_id) AS (\
     SELECT element_id, study_profile_id FROM meta \
     WHERE parent_id IS NULL OR parent_id NOT IN (SELECT element_id FROM meta) \
     UNION ALL \
     SELECT c.element_id, COALESCE(c.study_profile_id, e.profile_id) \
     FROM meta c JOIN effective e ON c.parent_id = e.element_id) \
     SELECT element_id, COALESCE(profile_id, \
     (SELECT id FROM study_profiles ORDER BY is_default DESC, created_at ASC LIMIT 1)) AS profile_id \
     FROM effective";

fn push_study_profile_clause(
    query_builder: &mut QueryBuilder<Sqlite>,
    operator: &SelectFilterOperator,
    profile_ids: &[Uuid],
) {
    query_builder.push(format!(
        "m.element_id IN (SELECT element_id FROM ({EFFECTIVE_PROFILES}) WHERE "
    ));
    // `profile_id` is only null without any profile, which is none of the listed ones.
    push_select_clause(query_builder, "profile_id", operator, profile_ids);
    query_builder.push(")");
}

/// Which way a `withinDays` window points: a due date lies ahead of today, a creation date
/// behind it.
#[derive(Debug, Clone, Copy)]
enum DateDirection {
    Past,
    Future,
}

/// Today in the user's timezone: timestamps are UTC, but the app rolls the day over at local
/// midnight (`common::utils::day_boundary`).
const TODAY: &str = "date('now', 'localtime')";

/// The stored UTC timestamp in `column_expr` as a local calendar date, so it
/// can be compared against `TODAY` or against a date the user picked.
fn local_date(column_expr: &str) -> String {
    format!("date({column_expr}, 'localtime')")
}

fn push_date_clause(
    query_builder: &mut QueryBuilder<Sqlite>,
    column_expr: &str,
    direction: DateDirection,
    operator: &DateFilterOperator,
    days: &Option<i64>,
    from: &Option<String>,
    to: &Option<String>,
) {
    match operator {
        // Folders are never studied, so they don't count as waiting for a date.
        DateFilterOperator::Never => {
            query_builder.push(format!(
                "{column_expr} IS NULL AND m.element_type != 'folder'"
            ));
        }
        DateFilterOperator::Today => {
            query_builder.push(format!("{} = {TODAY}", local_date(column_expr)));
        }
        DateFilterOperator::Overdue => {
            query_builder.push(format!("{} < {TODAY}", local_date(column_expr)));
        }
        DateFilterOperator::TodayOrOverdue => {
            query_builder.push(format!("{} <= {TODAY}", local_date(column_expr)));
        }
        DateFilterOperator::MoreThanDaysAgo => match days {
            Some(days) => {
                query_builder.push(format!(
                    "{} < date('now', 'localtime', '-' || ",
                    local_date(column_expr)
                ));
                query_builder.push_bind(*days);
                query_builder.push(" || ' days')");
            }
            None => {
                query_builder.push("1 = 1");
            }
        },
        DateFilterOperator::WithinDays => match days {
            Some(days) => {
                query_builder.push(format!("{} BETWEEN ", local_date(column_expr)));
                match direction {
                    DateDirection::Future => {
                        query_builder.push(format!("{TODAY} AND date('now', 'localtime', '+' || "));
                        query_builder.push_bind(*days);
                        query_builder.push(" || ' days')");
                    }
                    DateDirection::Past => {
                        query_builder.push("date('now', 'localtime', '-' || ");
                        query_builder.push_bind(*days);
                        query_builder.push(format!(" || ' days') AND {TODAY}"));
                    }
                }
            }
            None => {
                query_builder.push("1 = 1");
            }
        },
        DateFilterOperator::On => match from {
            Some(from) => {
                query_builder.push(format!("{} = date(", local_date(column_expr)));
                query_builder.push_bind(from.clone());
                query_builder.push(")");
            }
            None => {
                query_builder.push("1 = 1");
            }
        },
        DateFilterOperator::Before => match from {
            Some(from) => {
                query_builder.push(format!("{} < date(", local_date(column_expr)));
                query_builder.push_bind(from.clone());
                query_builder.push(")");
            }
            None => {
                query_builder.push("1 = 1");
            }
        },
        DateFilterOperator::After => match from {
            Some(from) => {
                query_builder.push(format!("{} > date(", local_date(column_expr)));
                query_builder.push_bind(from.clone());
                query_builder.push(")");
            }
            None => {
                query_builder.push("1 = 1");
            }
        },
        DateFilterOperator::Between => match (from, to) {
            (Some(from), Some(to)) => {
                query_builder.push(format!("{} BETWEEN date(", local_date(column_expr)));
                query_builder.push_bind(from.clone());
                query_builder.push(") AND date(");
                query_builder.push_bind(to.clone());
                query_builder.push(")");
            }
            _ => {
                query_builder.push("1 = 1");
            }
        },
    }
}

/// Matches the logs the home page's heatmap counts, so a day lists what it shows. A deleted element's logs
/// stay without its id, which would make `NOT IN` match nothing.
fn push_reviewed_date_clause(
    query_builder: &mut QueryBuilder<Sqlite>,
    operator: &DateFilterOperator,
    days: &Option<i64>,
    from: &Option<String>,
    to: &Option<String>,
) {
    let never = matches!(operator, DateFilterOperator::Never);
    if never {
        query_builder.push("m.element_type != 'folder' AND m.element_id NOT IN (");
    } else {
        query_builder.push("m.element_id IN (");
    }
    for (index, logs) in [
        "SELECT card_id FROM card_review_logs WHERE card_id IS NOT NULL",
        "SELECT element_id FROM learning_asset_review_logs WHERE element_id IS NOT NULL
            AND (action = 'next' OR duration_ms IS NOT NULL)",
    ]
    .into_iter()
    .enumerate()
    {
        if index > 0 {
            query_builder.push(" UNION ALL ");
        }
        query_builder.push(logs);
        if !never {
            query_builder.push(" AND ");
            push_date_clause(
                query_builder,
                "reviewed_at",
                DateDirection::Past,
                operator,
                days,
                from,
                to,
            );
        }
    }
    query_builder.push(")");
}

fn push_select_clause(
    query_builder: &mut QueryBuilder<Sqlite>,
    column: &str,
    operator: &SelectFilterOperator,
    ids: &[Uuid],
) {
    if ids.is_empty() {
        query_builder.push(match operator {
            SelectFilterOperator::IsNoneOf => "1 = 1",
            SelectFilterOperator::IsAnyOf => "1 = 0",
        });
        return;
    }
    let hyphenated_ids: Vec<Hyphenated> = ids.iter().map(|id| id.hyphenated()).collect();
    match operator {
        SelectFilterOperator::IsAnyOf => {
            query_builder.push(format!("{column} IN ("));
            push_in_list(query_builder, &hyphenated_ids);
            query_builder.push(")");
        }
        SelectFilterOperator::IsNoneOf => {
            query_builder.push(format!("{column} IS NULL OR {column} NOT IN ("));
            push_in_list(query_builder, &hyphenated_ids);
            query_builder.push(")");
        }
    }
}

fn push_select_clause_str(
    query_builder: &mut QueryBuilder<Sqlite>,
    column: &str,
    operator: &SelectFilterOperator,
    values: &[String],
) {
    if values.is_empty() {
        query_builder.push(match operator {
            SelectFilterOperator::IsNoneOf => "1 = 1",
            SelectFilterOperator::IsAnyOf => "1 = 0",
        });
        return;
    }
    match operator {
        SelectFilterOperator::IsAnyOf => {
            query_builder.push(format!("{column} IN ("));
            push_in_list(query_builder, values);
            query_builder.push(")");
        }
        SelectFilterOperator::IsNoneOf => {
            query_builder.push(format!("{column} NOT IN ("));
            push_in_list(query_builder, values);
            query_builder.push(")");
        }
    }
}

fn push_in_list<T>(query_builder: &mut QueryBuilder<Sqlite>, values: &[T])
where
    T: Clone + Send + 'static + sqlx::Type<Sqlite> + for<'q> sqlx::Encode<'q, Sqlite>,
{
    let mut separated = query_builder.separated(", ");
    for value in values {
        separated.push_bind(value.clone());
    }
}

fn element_type_string(node_type: &ElementNodeType) -> String {
    match node_type {
        ElementNodeType::Folder => "folder".into(),
        ElementNodeType::LearningAsset => "learning_asset".into(),
        ElementNodeType::Extract => "extract".into(),
        ElementNodeType::Card => "card".into(),
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::card_content::CardContent;
    use crate::elements::value_objects::card_type::CardType;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::study::value_objects::priority_inheritance_policy::PriorityInheritancePolicy;
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::bibliographical_sources::entities::bibliographical_source::BibliographicalSource;
    use crate::bibliographical_sources::repositories::bibliographical_source_repository::BibliographicalSourceRepository;
    use crate::bibliographical_sources::value_objects::bibliographical_source_type::BibliographicalSourceType;
    use crate::common::utils::day_boundary::{local_date as local_date_of, start_of_today_utc};
    use crate::elements::entities::card::Card;
    use crate::elements::entities::folder::Folder;
    use crate::elements::entities::learning_asset::LearningAsset;
    use crate::elements::entities::learning_asset_split::LearningAssetSplit;
    use crate::elements::repositories::card_repository::CardRepository;
    use crate::elements::repositories::folder_repository::FolderRepository;
    use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
    use crate::elements::services::priority_service::PriorityService;
    use crate::elements::value_objects::element_id::ElementId;
    use crate::elements::value_objects::learning_asset_content::LearningAssetContent;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::reading_position::ReadingPosition;
    use crate::infrastructure::repositories::sqlite::sqlite_bibliographical_source_repository::SqliteBibliographicalSourceRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_card_repository::SqliteCardRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_card_review_log_repository::SqliteCardReviewLogRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_card_review_repository::SqliteCardReviewRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_folder_repository::SqliteFolderRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_repository::SqliteLearningAssetRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_study_profile_repository::SqliteStudyProfileRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_trash_repository::SqliteTrashRepository;
    use crate::saved_queries::entities::saved_query_filter::{
        DateFilterOperator, DescendantFilterOperator, ElementNodeType, TagsFilterOperator,
    };
    use crate::study::entities::card_review::CardReview;
    use crate::study::entities::card_review_log::CardReviewLog;
    use crate::study::entities::learning_asset_review::LearningAssetReview;
    use crate::study::entities::learning_asset_review_log::LearningAssetReviewLog;
    use crate::study::entities::study_profile::StudyProfile;
    use crate::study::repositories::card_review_log_repository::CardReviewLogRepository;
    use crate::study::repositories::card_review_repository::CardReviewRepository;
    use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
    use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
    use crate::study::repositories::study_profile_repository::StudyProfileRepository;
    use crate::study::value_objects::card_state::CardState;
    use crate::study::value_objects::element_status::ElementStatus;
    use crate::study::value_objects::learning_asset_action::LearningAssetAction;
    use crate::study::value_objects::rating::Rating;
    use crate::test_utils::create_test_injector;
    use crate::trash::repositories::trash_repository::TrashRepository;
    use chrono::Duration;
    use uuid::Uuid;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        register_scope!(
            injector,
            dyn CardReviewLogRepository,
            SqliteCardReviewLogRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetReviewRepository,
            SqliteLearningAssetReviewRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetReviewLogRepository,
            SqliteLearningAssetReviewLogRepository
        );
        register_scope!(injector, dyn TrashRepository, SqliteTrashRepository);
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(
            injector,
            dyn BibliographicalSourceRepository,
            SqliteBibliographicalSourceRepository
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(injector, dyn SearchRepository, SqliteSearchRepository);
        injector
    }

    fn make_folder(name: &str, priority: FractionalIndex) -> Folder {
        Folder {
            meta: Meta {
                element_id: ElementId::Folder(Uuid::new_v4()),
                name: name.into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent: None,
                position: FractionalIndex::default(),
                priority,
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
        }
    }

    async fn create_profile(
        study_profile_repository: &Arc<dyn StudyProfileRepository>,
        is_default: bool,
    ) -> Uuid {
        let profile = StudyProfile {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            modified_at: Utc::now(),
            name: "Profile".into(),
            is_default,
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule::EXTRACT_DEFAULT,
            maximum_interval_days:
                crate::study::entities::study_profile::DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: crate::study::entities::study_profile::DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: crate::study::entities::study_profile::DEFAULT_LEECH_THRESHOLD,
            leech_action: crate::study::value_objects::leech_action::LeechAction::TagOnly,
            card_initial_interval_days: 1.0,
            bury_new_siblings: false,
            bury_review_siblings: false,
            recall_enabled: true,
            recall_heading_level: 2,
            recall_min_words: 200,
            priority_inheritance_policy: PriorityInheritancePolicy::default(),
        };
        study_profile_repository.create(&profile).await.unwrap();
        profile.id
    }

    fn make_card(name: &str, priority: FractionalIndex) -> Card {
        Card {
            meta: Meta {
                element_id: ElementId::Card(Uuid::new_v4()),
                name: name.into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent: None,
                position: FractionalIndex::default(),
                priority,
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
            content: CardContent::basic("front", "back"),
        }
    }

    fn make_learning_asset(name: &str, priority: FractionalIndex) -> LearningAsset {
        LearningAsset {
            r#type: Default::default(),
            meta: Meta {
                element_id: ElementId::LearningAsset(Uuid::new_v4()),
                name: name.into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent: None,
                position: FractionalIndex::default(),
                priority,
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
            read_point: ReadingPosition::default(),
            interval_multiplier: 1.0,
        }
    }

    #[tokio::test]
    async fn search_no_filters_returns_all_live_elements_ordered_by_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        // Names in reverse order, so only a priority sort passes.
        let first = make_folder("B", FractionalIndex::default());
        let second = make_folder("A", FractionalIndex::new_after(&FractionalIndex::default()));
        let first_id = first.meta.element_id;
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();

        // Act

        let results = search_repository
            .search(
                &[],
                SearchSort {
                    column: SearchSortColumn::Priority,
                    direction: SortDirection::Asc,
                },
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(2, results.len());
        assert_eq!(first_id, results[0].element_id);
        assert_eq!(second_id, results[1].element_id);
        assert_eq!(1, results[0].priority.position);
        assert_eq!(2, results[0].priority.total);
    }

    #[tokio::test]
    async fn search_name_filter_contains_matches_case_insensitively() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let matching = make_folder("Philosophy Backlog", FractionalIndex::default());
        let other = make_folder(
            "Chemistry",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let matching_id = matching.meta.element_id;
        folder_repository.create(matching).await.unwrap();
        folder_repository.create(other).await.unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Contains,
            value: "philo".into(),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(matching_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_element_with_several_tags_returns_them_in_their_saved_order() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let folder = make_folder("Folder", FractionalIndex::default());
        let folder_id = folder.meta.element_id;
        folder_repository.create(folder).await.unwrap();
        meta_repository
            .update_tags(folder_id, vec!["zebra".into(), "apple".into()])
            .await
            .unwrap();

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["zebra", "apple"], results[0].tags);
    }

    #[tokio::test]
    async fn search_more_results_than_sqlite_variable_limit_returns_their_tags() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let count = 33_000;
        {
            let tx = scope.resolve::<DbTransaction>().await;
            let mut tx = tx.lock().await;
            sqlx::query(
                "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < $1)
                 INSERT INTO meta (element_id, element_type, name, position, priority)
                 SELECT printf('00000000-0000-4000-8000-%012d', i), 'folder', 'Folder',
                     CAST(i AS BLOB), CAST(i AS BLOB)
                 FROM n",
            )
            .bind(count)
            .execute(tx.as_mut())
            .await
            .unwrap();
        }
        let tagged_id =
            ElementId::Folder(Uuid::parse_str("00000000-0000-4000-8000-000000000001").unwrap());
        meta_repository
            .update_tags(tagged_id, vec!["math".into()])
            .await
            .unwrap();

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(count as usize, results.len());
        let tagged = results
            .iter()
            .find(|result| result.element_id == tagged_id)
            .unwrap();
        assert_eq!(vec!["math"], tagged.tags);
    }

    #[tokio::test]
    async fn search_tags_filter_is_any_of_returns_only_tagged_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let tagged = make_folder("Tagged", FractionalIndex::default());
        let untagged = make_folder(
            "Untagged",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let tagged_id = tagged.meta.element_id;
        folder_repository.create(tagged).await.unwrap();
        folder_repository.create(untagged).await.unwrap();
        meta_repository
            .update_tags(tagged_id, vec!["philosophy".into()])
            .await
            .unwrap();

        let filters = vec![ElementFilter::Tags {
            id: Uuid::new_v4(),
            operator: TagsFilterOperator::IsAnyOf,
            tags: vec!["philosophy".into()],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(tagged_id, results[0].element_id);
        assert_eq!(1, results[0].tags.len());
        assert_eq!("philosophy", results[0].tags[0]);
    }

    #[tokio::test]
    async fn search_returns_card_due_date_from_card_review() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let card_review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let card = make_card("Card", FractionalIndex::default());
        let card_id = card.meta.element_id;
        card_repository.create(card).await.unwrap();

        let due = Utc::now();
        card_review_repository
            .upsert(&CardReview {
                card_id: card_id.id(),
                due,
                stability: 1.0,
                stability_fast: 1.0,
                difficulty: 1.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(due.timestamp(), results[0].due.unwrap().timestamp());
    }

    #[tokio::test]
    async fn search_priority_filter_between_excludes_out_of_range_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let pos_c = FractionalIndex::new_after(&pos_b);
        let first = make_folder("A", pos_a);
        let second = make_folder("B", pos_b);
        let third = make_folder("C", pos_c);
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();
        folder_repository.create(third).await.unwrap();

        // position 1 -> percentile 0%, position 2 -> percentile 50%, position 3 -> percentile 100%
        let filters = vec![ElementFilter::Priority {
            id: Uuid::new_v4(),
            operator: RangeFilterOperator::Between,
            min: 50,
            max: 80,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(second_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_name_filter_equals_matches_exact_name_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let exact = make_folder("Physics", FractionalIndex::default());
        let longer = make_folder(
            "Physics 101",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let exact_id = exact.meta.element_id;
        folder_repository.create(exact).await.unwrap();
        folder_repository.create(longer).await.unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Equals,
            value: "physics".into(),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(exact_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_name_filter_starts_with_matches_prefix_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let matching = make_folder("Biology", FractionalIndex::default());
        let other = make_folder(
            "Chemistry",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let matching_id = matching.meta.element_id;
        folder_repository.create(matching).await.unwrap();
        folder_repository.create(other).await.unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::StartsWith,
            value: "Bio".into(),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(matching_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_name_filter_ends_with_matches_suffix_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let matching = make_folder("Backlog", FractionalIndex::default());
        let other = make_folder(
            "Chemistry",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let matching_id = matching.meta.element_id;
        folder_repository.create(matching).await.unwrap();
        folder_repository.create(other).await.unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::EndsWith,
            value: "log".into(),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(matching_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_name_filter_escapes_like_wildcards_in_value() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let literal = make_folder("50%_done", FractionalIndex::default());
        let other = make_folder(
            "50Xdone",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let literal_id = literal.meta.element_id;
        folder_repository.create(literal).await.unwrap();
        folder_repository.create(other).await.unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Contains,
            value: "%_".into(),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(literal_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_tags_filter_is_none_of_excludes_tagged_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let tagged = make_folder("Tagged", FractionalIndex::default());
        let untagged = make_folder(
            "Untagged",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let tagged_id = tagged.meta.element_id;
        let untagged_id = untagged.meta.element_id;
        folder_repository.create(tagged).await.unwrap();
        folder_repository.create(untagged).await.unwrap();
        meta_repository
            .update_tags(tagged_id, vec!["philosophy".into()])
            .await
            .unwrap();

        let filters = vec![ElementFilter::Tags {
            id: Uuid::new_v4(),
            operator: TagsFilterOperator::IsNoneOf,
            tags: vec!["philosophy".into()],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(untagged_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_tags_filter_is_all_of_requires_every_tag() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let both = make_folder("Both", FractionalIndex::default());
        let one = make_folder(
            "OneOnly",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let both_id = both.meta.element_id;
        let one_id = one.meta.element_id;
        folder_repository.create(both).await.unwrap();
        folder_repository.create(one).await.unwrap();
        meta_repository
            .update_tags(both_id, vec!["philosophy".into(), "history".into()])
            .await
            .unwrap();
        meta_repository
            .update_tags(one_id, vec!["philosophy".into()])
            .await
            .unwrap();

        let filters = vec![ElementFilter::Tags {
            id: Uuid::new_v4(),
            operator: TagsFilterOperator::IsAllOf,
            tags: vec!["philosophy".into(), "history".into()],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(both_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_tags_filter_is_any_of_with_empty_tags_returns_no_results() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        folder_repository
            .create(make_folder("Solo", FractionalIndex::default()))
            .await
            .unwrap();

        let filters = vec![ElementFilter::Tags {
            id: Uuid::new_v4(),
            operator: TagsFilterOperator::IsAnyOf,
            tags: vec![],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert!(results.is_empty());
    }

    #[tokio::test]
    async fn search_tags_filter_is_none_of_with_empty_tags_returns_all_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        folder_repository
            .create(make_folder("Solo", FractionalIndex::default()))
            .await
            .unwrap();

        let filters = vec![ElementFilter::Tags {
            id: Uuid::new_v4(),
            operator: TagsFilterOperator::IsNoneOf,
            tags: vec![],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
    }

    #[tokio::test]
    async fn search_element_type_filter_returns_only_matching_types() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let folder = make_folder("Folder", FractionalIndex::default());
        let card = make_card(
            "Card",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let card_id = card.meta.element_id;
        folder_repository.create(folder).await.unwrap();
        card_repository.create(card).await.unwrap();

        let filters = vec![ElementFilter::ElementType {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsAnyOf,
            types: vec![ElementNodeType::Card],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(card_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_card_type_filter_is_none_of_returns_only_other_cards() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let first = FractionalIndex::default();
        let second = FractionalIndex::new_after(&first);
        let third = FractionalIndex::new_after(&second);
        let basic = make_card("Basic", second);
        let basic_id = basic.meta.element_id;
        let cloze = Card {
            content: CardContent::default().into_type(CardType::Cloze),
            ..make_card("Cloze", third)
        };
        folder_repository
            .create(make_folder("Folder", first))
            .await
            .unwrap();
        card_repository.create(basic).await.unwrap();
        card_repository.create(cloze).await.unwrap();

        let filters = vec![ElementFilter::CardType {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsNoneOf,
            types: vec![CardType::Cloze],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(basic_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_element_type_filter_is_none_of_excludes_matching_types() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let folder = make_folder("Folder", FractionalIndex::default());
        let card = make_card(
            "Card",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let folder_id = folder.meta.element_id;
        folder_repository.create(folder).await.unwrap();
        card_repository.create(card).await.unwrap();

        let filters = vec![ElementFilter::ElementType {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsNoneOf,
            types: vec![ElementNodeType::Card],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(folder_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_study_profile_filter_returns_only_assigned_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let study_profile_repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let assigned = make_folder("Assigned", FractionalIndex::default());
        let unassigned = make_folder(
            "Unassigned",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let assigned_id = assigned.meta.element_id;
        folder_repository.create(assigned).await.unwrap();
        folder_repository.create(unassigned).await.unwrap();

        // A separate default, so the unassigned folder doesn't fall back to the filtered profile.
        create_profile(&study_profile_repository, true).await;
        let profile_id = create_profile(&study_profile_repository, false).await;
        meta_repository
            .set_study_profile(assigned_id, Some(profile_id))
            .await
            .unwrap();

        let filters = vec![ElementFilter::StudyProfile {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsAnyOf,
            profile_ids: vec![profile_id],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(assigned_id, results[0].element_id);
    }

    fn profile_filter(operator: SelectFilterOperator, profile_id: Uuid) -> Vec<ElementFilter> {
        vec![ElementFilter::StudyProfile {
            id: Uuid::new_v4(),
            operator,
            profile_ids: vec![profile_id],
        }]
    }

    #[tokio::test]
    async fn search_study_profile_filter_includes_elements_inheriting_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let study_profile_repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        create_profile(&study_profile_repository, true).await;
        let profile_id = create_profile(&study_profile_repository, false).await;
        let parent = make_folder("Parent", FractionalIndex::default());
        let parent_id = parent.meta.element_id;
        let mut child = make_folder(
            "Child",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        child.meta.parent = Some(parent_id);
        let child_id = child.meta.element_id;
        folder_repository.create(parent).await.unwrap();
        folder_repository.create(child).await.unwrap();
        meta_repository
            .set_study_profile(parent_id, Some(profile_id))
            .await
            .unwrap();

        // Act

        let actual = search_repository
            .matching_ids(&profile_filter(SelectFilterOperator::IsAnyOf, profile_id))
            .await
            .unwrap();

        // Assert

        assert_eq!(HashSet::from([parent_id, child_id]), actual);
    }

    #[tokio::test]
    async fn search_default_study_profile_filter_includes_elements_without_a_profile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let study_profile_repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let default_id = create_profile(&study_profile_repository, true).await;
        let folder = make_folder("Folder", FractionalIndex::default());
        let folder_id = folder.meta.element_id;
        folder_repository.create(folder).await.unwrap();

        // Act

        let actual = search_repository
            .matching_ids(&profile_filter(SelectFilterOperator::IsAnyOf, default_id))
            .await
            .unwrap();

        // Assert

        assert_eq!(HashSet::from([folder_id]), actual);
    }

    #[tokio::test]
    async fn search_study_profile_is_none_of_filter_excludes_elements_inheriting_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let study_profile_repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        create_profile(&study_profile_repository, true).await;
        let profile_id = create_profile(&study_profile_repository, false).await;
        let parent = make_folder("Parent", FractionalIndex::default());
        let parent_id = parent.meta.element_id;
        let mut child = make_folder(
            "Child",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        child.meta.parent = Some(parent_id);
        let other = make_folder(
            "Other",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let other_id = other.meta.element_id;
        folder_repository.create(parent).await.unwrap();
        folder_repository.create(child).await.unwrap();
        folder_repository.create(other).await.unwrap();
        meta_repository
            .set_study_profile(parent_id, Some(profile_id))
            .await
            .unwrap();

        // Act

        let actual = search_repository
            .matching_ids(&profile_filter(SelectFilterOperator::IsNoneOf, profile_id))
            .await
            .unwrap();

        // Assert

        assert_eq!(HashSet::from([other_id]), actual);
    }

    #[tokio::test]
    async fn search_bibliographical_source_filter_returns_only_matching_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let bibliographical_source_repository =
            scope.resolve::<dyn BibliographicalSourceRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let matching = make_folder("Matching", FractionalIndex::default());
        let other = make_folder(
            "Other",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let matching_id = matching.meta.element_id;
        folder_repository.create(matching).await.unwrap();
        folder_repository.create(other).await.unwrap();

        let source_id = Uuid::new_v4();
        bibliographical_source_repository
            .create(&BibliographicalSource {
                id: source_id,
                title: "Source".into(),
                authors: None,
                publication_date: None,
                source_type: BibliographicalSourceType::File,
                location: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            })
            .await
            .unwrap();
        meta_repository
            .set_bibliographical_source(matching_id, Some(source_id))
            .await
            .unwrap();

        let filters = vec![ElementFilter::BibliographicalSource {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsAnyOf,
            source_ids: vec![source_id],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(matching_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_status_filter_returns_only_elements_with_matching_status() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let suspended = make_card("Suspended", FractionalIndex::default());
        let active = make_card(
            "Active",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let suspended_id = suspended.meta.element_id;
        let active_id = active.meta.element_id;
        card_repository.create(suspended).await.unwrap();
        card_repository.create(active).await.unwrap();
        folder_repository
            .create(make_folder("Folder", FractionalIndex::default()))
            .await
            .unwrap();
        meta_repository
            .set_suspended(suspended_id, true)
            .await
            .unwrap();

        let filter = |operator| {
            vec![ElementFilter::Status {
                id: Uuid::new_v4(),
                operator,
                statuses: vec![ElementStatus::Suspended],
            }]
        };

        // Act

        let any_of = search_repository
            .search(
                &filter(SelectFilterOperator::IsAnyOf),
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();
        let none_of = search_repository
            .search(
                &filter(SelectFilterOperator::IsNoneOf),
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(
            vec![suspended_id],
            any_of.iter().map(|r| r.element_id).collect::<Vec<_>>()
        );
        assert_eq!(
            vec![active_id],
            none_of.iter().map(|r| r.element_id).collect::<Vec<_>>()
        );
    }

    #[tokio::test]
    async fn search_status_filter_none_of_nothing_excludes_folders() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let card = make_card("Card", FractionalIndex::default());
        let card_id = card.meta.element_id;
        card_repository.create(card).await.unwrap();
        folder_repository
            .create(make_folder("Folder", FractionalIndex::default()))
            .await
            .unwrap();
        let filters = vec![ElementFilter::Status {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsNoneOf,
            statuses: vec![],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(
            vec![card_id],
            results.iter().map(|r| r.element_id).collect::<Vec<_>>()
        );
    }

    #[tokio::test]
    async fn search_status_filter_finished_returns_finished_extract() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;
        let review_repository = scope.resolve::<dyn LearningAssetReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        card_repository
            .create(make_card("Card", FractionalIndex::default()))
            .await
            .unwrap();
        let asset_id = ElementId::LearningAsset(Uuid::new_v4());
        learning_asset_repository
            .create(
                LearningAsset {
                    r#type: Default::default(),
                    interval_multiplier: 1.2,
                    meta: Meta {
                        element_id: asset_id,
                        ..make_card("Asset", FractionalIndex::default()).meta
                    },
                    read_point: ReadingPosition::default(),
                },
                LearningAssetContent::Extracted(Vec::new()),
            )
            .await
            .unwrap();
        review_repository
            .upsert(&LearningAssetReview {
                element_id: asset_id,
                due: Utc::now(),
                interval_days: 0.0,
                last_reviewed: None,
                finished_at: Some(Utc::now()),
            })
            .await
            .unwrap();

        let filters = vec![ElementFilter::Status {
            id: Uuid::new_v4(),
            operator: SelectFilterOperator::IsAnyOf,
            statuses: vec![ElementStatus::Finished],
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(
            vec![asset_id],
            results.iter().map(|r| r.element_id).collect::<Vec<_>>()
        );
    }

    #[tokio::test]
    async fn search_due_date_filter_today_returns_only_elements_due_today() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let card_review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let due_today = make_card("DueToday", FractionalIndex::default());
        let due_later = make_card(
            "DueLater",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let due_today_id = due_today.meta.element_id;
        let due_later_id = due_later.meta.element_id;
        card_repository.create(due_today).await.unwrap();
        card_repository.create(due_later).await.unwrap();

        card_review_repository
            .upsert(&CardReview {
                card_id: due_today_id.id(),
                due: Utc::now(),
                stability: 1.0,
                stability_fast: 1.0,
                difficulty: 1.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();
        card_review_repository
            .upsert(&CardReview {
                card_id: due_later_id.id(),
                due: Utc::now() + Duration::days(10),
                stability: 1.0,
                stability_fast: 1.0,
                difficulty: 1.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();

        let filters = vec![ElementFilter::DueDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::Today,
            days: None,
            from: None,
            to: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(due_today_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_due_date_filter_within_days_excludes_elements_due_later() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let card_review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let due_soon = make_card("DueSoon", FractionalIndex::default());
        let due_far = make_card(
            "DueFar",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let due_soon_id = due_soon.meta.element_id;
        let due_far_id = due_far.meta.element_id;
        card_repository.create(due_soon).await.unwrap();
        card_repository.create(due_far).await.unwrap();

        card_review_repository
            .upsert(&CardReview {
                card_id: due_soon_id.id(),
                due: Utc::now() + Duration::days(2),
                stability: 1.0,
                stability_fast: 1.0,
                difficulty: 1.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();
        card_review_repository
            .upsert(&CardReview {
                card_id: due_far_id.id(),
                due: Utc::now() + Duration::days(30),
                stability: 1.0,
                stability_fast: 1.0,
                difficulty: 1.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();

        let filters = vec![ElementFilter::DueDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::WithinDays,
            days: Some(5),
            from: None,
            to: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(due_soon_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_created_date_filter_today_matches_whole_local_day() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        // Both ends of the user's own day, which for any timezone but UTC fall
        // on a different UTC calendar date than the local one.
        let mut just_after_midnight = make_folder("AfterMidnight", FractionalIndex::default());
        let mut just_before_midnight = make_folder(
            "BeforeMidnight",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        just_after_midnight.meta.created_at = start_of_today_utc() + Duration::minutes(1);
        just_before_midnight.meta.created_at =
            start_of_today_utc() + Duration::days(1) - Duration::minutes(1);
        folder_repository.create(just_after_midnight).await.unwrap();
        folder_repository
            .create(just_before_midnight)
            .await
            .unwrap();

        let filters = vec![ElementFilter::CreatedDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::Today,
            days: None,
            from: None,
            to: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(2, results.len());
    }

    #[tokio::test]
    async fn search_created_date_filter_within_days_returns_recently_created_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let mut recent = make_folder("Recent", FractionalIndex::default());
        let mut old = make_folder(
            "Old",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        recent.meta.created_at = Utc::now() - Duration::days(2);
        old.meta.created_at = Utc::now() - Duration::days(20);
        let recent_id = recent.meta.element_id;
        folder_repository.create(recent).await.unwrap();
        folder_repository.create(old).await.unwrap();

        let filters = vec![ElementFilter::CreatedDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::WithinDays,
            days: Some(7),
            from: None,
            to: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(recent_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_created_date_filter_between_returns_elements_in_range() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let mut in_range = make_folder("InRange", FractionalIndex::default());
        let mut out_of_range = make_folder(
            "OutOfRange",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        in_range.meta.created_at = Utc::now() - Duration::days(5);
        out_of_range.meta.created_at = Utc::now() - Duration::days(60);
        let in_range_id = in_range.meta.element_id;
        folder_repository.create(in_range).await.unwrap();
        folder_repository.create(out_of_range).await.unwrap();

        let from = (Utc::now() - Duration::days(10))
            .format("%Y-%m-%d")
            .to_string();
        let to = Utc::now().format("%Y-%m-%d").to_string();
        let filters = vec![ElementFilter::CreatedDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::Between,
            days: None,
            from: Some(from),
            to: Some(to),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(in_range_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_returns_learning_asset_due_date_from_learning_asset_review() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;
        let learning_asset_review_repository =
            scope.resolve::<dyn LearningAssetReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let learning_asset = make_learning_asset("Asset", FractionalIndex::default());
        let learning_asset_id = learning_asset.meta.element_id;
        learning_asset_repository
            .create(
                learning_asset,
                LearningAssetContent::Extracted(vec![LearningAssetSplit::new(0, "content".into())]),
            )
            .await
            .unwrap();

        let due = Utc::now();
        learning_asset_review_repository
            .upsert(&LearningAssetReview {
                element_id: learning_asset_id,
                due,
                interval_days: 1.0,
                last_reviewed: None,
                finished_at: None,
            })
            .await
            .unwrap();

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(due.timestamp(), results[0].due.unwrap().timestamp());
    }

    #[tokio::test]
    async fn search_finished_element_has_no_due_date_and_does_not_match_due_filters() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;
        let learning_asset_review_repository =
            scope.resolve::<dyn LearningAssetReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let learning_asset = make_learning_asset("Asset", FractionalIndex::default());
        let learning_asset_id = learning_asset.meta.element_id;
        learning_asset_repository
            .create(
                learning_asset,
                LearningAssetContent::Extracted(vec![LearningAssetSplit::new(0, "content".into())]),
            )
            .await
            .unwrap();

        let due = Utc::now();
        learning_asset_review_repository
            .upsert(&LearningAssetReview {
                element_id: learning_asset_id,
                due,
                interval_days: 1.0,
                last_reviewed: None,
                finished_at: Some(Utc::now()),
            })
            .await
            .unwrap();

        let before_tomorrow = ElementFilter::DueDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::Before,
            days: None,
            from: Some((due + chrono::Duration::days(1)).to_rfc3339()),
            to: None,
        };

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();
        let due_results = search_repository
            .search(&[before_tomorrow], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(None, results[0].due);
        assert!(due_results.is_empty());
    }

    #[tokio::test]
    async fn search_excludes_trashed_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let trash_repository = scope.resolve::<dyn TrashRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let live = make_folder("Live", FractionalIndex::default());
        let trashed = make_folder(
            "Trashed",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let live_id = live.meta.element_id;
        let trashed_id = trashed.meta.element_id;
        folder_repository.create(live).await.unwrap();
        folder_repository.create(trashed).await.unwrap();

        trash_repository
            .trash(trashed_id, Utc::now())
            .await
            .unwrap();

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(live_id, results[0].element_id);
        assert_ne!(trashed_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_combines_multiple_filters_with_and_semantics() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let matches_both = make_folder("Philosophy Notes", FractionalIndex::default());
        let matches_name_only = make_folder(
            "Philosophy Untagged",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let matches_tag_only = make_folder(
            "Chemistry Notes",
            FractionalIndex::new_after(&FractionalIndex::new_after(&FractionalIndex::default())),
        );
        let matches_both_id = matches_both.meta.element_id;
        let matches_tag_only_id = matches_tag_only.meta.element_id;
        folder_repository.create(matches_both).await.unwrap();
        folder_repository.create(matches_name_only).await.unwrap();
        folder_repository.create(matches_tag_only).await.unwrap();
        meta_repository
            .update_tags(matches_both_id, vec!["philosophy".into()])
            .await
            .unwrap();
        meta_repository
            .update_tags(matches_tag_only_id, vec!["philosophy".into()])
            .await
            .unwrap();

        let filters = vec![
            ElementFilter::Name {
                id: Uuid::new_v4(),
                operator: StringFilterOperator::Contains,
                value: "Philosophy".into(),
            },
            ElementFilter::Tags {
                id: Uuid::new_v4(),
                operator: TagsFilterOperator::IsAnyOf,
                tags: vec!["philosophy".into()],
            },
        ];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(matches_both_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_with_no_matching_elements_returns_empty_vec() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        folder_repository
            .create(make_folder("Solo", FractionalIndex::default()))
            .await
            .unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Equals,
            value: "nonexistent".into(),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert!(results.is_empty());
    }

    fn make_child_folder(name: &str, parent: ElementId, priority: FractionalIndex) -> Folder {
        let mut folder = make_folder(name, priority);
        folder.meta.parent = Some(parent);
        folder
    }

    #[tokio::test]
    async fn search_descendant_of_filter_is_returns_nested_descendants_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let root = make_folder("Root", FractionalIndex::default());
        let root_id = root.meta.element_id;
        let child = make_child_folder(
            "Child",
            root_id,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let child_id = child.meta.element_id;
        let grandchild = make_child_folder(
            "Grandchild",
            child_id,
            FractionalIndex::new_after(&child.meta.priority),
        );
        let grandchild_id = grandchild.meta.element_id;
        let unrelated = make_folder(
            "Unrelated",
            FractionalIndex::new_after(&grandchild.meta.priority),
        );
        folder_repository.create(root).await.unwrap();
        folder_repository.create(child).await.unwrap();
        folder_repository.create(grandchild).await.unwrap();
        folder_repository.create(unrelated).await.unwrap();

        let filters = vec![ElementFilter::DescendantOf {
            id: Uuid::new_v4(),
            operator: DescendantFilterOperator::Is,
            ancestor: Some(root_id),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        let ids: Vec<ElementId> = results.iter().map(|r| r.element_id).collect();
        assert_eq!(vec![child_id, grandchild_id], ids);
    }

    #[tokio::test]
    async fn search_descendant_of_filter_is_or_self_returns_ancestor_and_descendants() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let root = make_folder("Root", FractionalIndex::default());
        let root_id = root.meta.element_id;
        let child = make_child_folder(
            "Child",
            root_id,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let child_id = child.meta.element_id;
        let grandchild = make_child_folder(
            "Grandchild",
            child_id,
            FractionalIndex::new_after(&child.meta.priority),
        );
        let grandchild_id = grandchild.meta.element_id;
        let unrelated = make_folder(
            "Unrelated",
            FractionalIndex::new_after(&grandchild.meta.priority),
        );
        folder_repository.create(root).await.unwrap();
        folder_repository.create(child).await.unwrap();
        folder_repository.create(grandchild).await.unwrap();
        folder_repository.create(unrelated).await.unwrap();

        let filters = vec![ElementFilter::DescendantOf {
            id: Uuid::new_v4(),
            operator: DescendantFilterOperator::IsOrSelf,
            ancestor: Some(root_id),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        let ids: Vec<ElementId> = results.iter().map(|r| r.element_id).collect();
        assert_eq!(vec![child_id, grandchild_id, root_id], ids);
    }

    #[tokio::test]
    async fn search_descendant_of_filter_is_not_excludes_descendants() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let root = make_folder("Root", FractionalIndex::default());
        let root_id = root.meta.element_id;
        let child = make_child_folder(
            "Child",
            root_id,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let unrelated = make_folder(
            "Unrelated",
            FractionalIndex::new_after(&child.meta.priority),
        );
        let unrelated_id = unrelated.meta.element_id;
        folder_repository.create(root).await.unwrap();
        folder_repository.create(child).await.unwrap();
        folder_repository.create(unrelated).await.unwrap();

        let filters = vec![ElementFilter::DescendantOf {
            id: Uuid::new_v4(),
            operator: DescendantFilterOperator::IsNot,
            ancestor: Some(root_id),
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        let ids: Vec<ElementId> = results.iter().map(|r| r.element_id).collect();
        assert_eq!(vec![root_id, unrelated_id], ids);
    }

    #[tokio::test]
    async fn search_descendant_of_filter_with_parent_cycle_terminates() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let tx = scope.resolve::<DbTransaction>().await;

        let first = make_folder("First", FractionalIndex::default());
        let first_id = first.meta.element_id;
        let second = make_child_folder(
            "Second",
            first_id,
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();
        // Concurrent moves merged by sync can leave two folders parenting each other.
        {
            let mut guard = tx.lock().await;
            sqlx::query(
                "UPDATE meta SET parent_id = $1, parent_type = 'folder' WHERE element_id = $2",
            )
            .bind(second_id.id().hyphenated())
            .bind(first_id.id().hyphenated())
            .execute(&mut *guard.as_mut())
            .await
            .unwrap();
        }

        let filters = vec![ElementFilter::DescendantOf {
            id: Uuid::new_v4(),
            operator: DescendantFilterOperator::Is,
            ancestor: Some(first_id),
        }];

        // Act

        let results = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            search_repository.search(&filters, SearchSort::default(), None),
        )
        .await
        .expect("search did not terminate")
        .unwrap();

        // Assert

        let ids: Vec<ElementId> = results.iter().map(|r| r.element_id).collect();
        assert_eq!(vec![first_id, second_id], ids);
    }

    #[tokio::test]
    async fn search_descendant_of_filter_without_ancestor_returns_all_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        folder_repository
            .create(make_folder("Solo", FractionalIndex::default()))
            .await
            .unwrap();

        let filters = vec![ElementFilter::DescendantOf {
            id: Uuid::new_v4(),
            operator: DescendantFilterOperator::Is,
            ancestor: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
    }

    #[tokio::test]
    async fn search_with_limit_returns_highest_priority_elements_only() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let first = make_folder("A", FractionalIndex::default());
        let second = make_folder("B", FractionalIndex::new_after(&first.meta.priority));
        let third = make_folder("C", FractionalIndex::new_after(&second.meta.priority));
        let first_id = first.meta.element_id;
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();
        folder_repository.create(third).await.unwrap();

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), Some(2))
            .await
            .unwrap();

        // Assert

        let ids: Vec<ElementId> = results.iter().map(|r| r.element_id).collect();
        assert_eq!(vec![first_id, second_id], ids);
        assert_eq!(3, results[0].priority.total);
    }

    #[tokio::test]
    async fn search_with_limit_and_priority_filter_limits_after_filtering() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let first = make_folder("A", FractionalIndex::default());
        let second = make_folder("B", FractionalIndex::new_after(&first.meta.priority));
        let third = make_folder("C", FractionalIndex::new_after(&second.meta.priority));
        let second_id = second.meta.element_id;
        folder_repository.create(first).await.unwrap();
        folder_repository.create(second).await.unwrap();
        folder_repository.create(third).await.unwrap();

        let filters = vec![ElementFilter::Priority {
            id: Uuid::new_v4(),
            operator: RangeFilterOperator::Between,
            min: 50,
            max: 100,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), Some(1))
            .await
            .unwrap();

        // Assert

        assert_eq!(1, results.len());
        assert_eq!(second_id, results[0].element_id);
    }

    fn ascending_priorities(count: usize) -> Vec<FractionalIndex> {
        let mut priorities = vec![FractionalIndex::default()];
        while priorities.len() < count {
            let next = FractionalIndex::new_after(priorities.last().unwrap());
            priorities.push(next);
        }
        priorities
    }

    fn sort(column: SearchSortColumn, direction: SortDirection) -> SearchSort {
        SearchSort { column, direction }
    }

    fn names(results: &[ElementSearchResult]) -> Vec<&str> {
        results.iter().map(|result| result.name.as_str()).collect()
    }

    #[tokio::test]
    async fn search_sort_by_name_orders_alphabetically_ignoring_case() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let priorities = ascending_priorities(3);
        for (name, priority) in ["Cherry", "apple", "Banana"].into_iter().zip(priorities) {
            folder_repository
                .create(make_folder(name, priority))
                .await
                .unwrap();
        }

        // Act

        let ascending = search_repository
            .search(&[], sort(SearchSortColumn::Name, SortDirection::Asc), None)
            .await
            .unwrap();
        let descending = search_repository
            .search(&[], sort(SearchSortColumn::Name, SortDirection::Desc), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["apple", "Banana", "Cherry"], names(&ascending));
        assert_eq!(vec!["Cherry", "Banana", "apple"], names(&descending));
    }

    #[tokio::test]
    async fn search_sort_by_name_match_puts_exact_then_prefix_matches_before_the_limit() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let by_priority = ["My notes", "Old notes", "Notes on Rust", "Notes", "Other"];
        for (name, priority) in by_priority.into_iter().zip(ascending_priorities(5)) {
            folder_repository
                .create(make_folder(name, priority))
                .await
                .unwrap();
        }
        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Contains,
            value: "notes".into(),
        }];

        // Act

        let results = search_repository
            .search(
                &filters,
                sort(SearchSortColumn::NameMatch, SortDirection::Asc),
                Some(3),
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Notes", "Notes on Rust", "My notes"], names(&results));
    }

    #[tokio::test]
    async fn search_sort_by_name_match_without_a_name_orders_by_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        for (name, priority) in ["B", "A"].into_iter().zip(ascending_priorities(2)) {
            folder_repository
                .create(make_folder(name, priority))
                .await
                .unwrap();
        }

        // Act

        let results = search_repository
            .search(
                &[],
                sort(SearchSortColumn::NameMatch, SortDirection::Asc),
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["B", "A"], names(&results));
    }

    #[tokio::test]
    async fn search_sort_by_type_orders_alphabetically_by_label() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let priorities = ascending_priorities(3);
        learning_asset_repository
            .create(
                make_learning_asset("Asset", priorities[0].clone()),
                LearningAssetContent::Extracted(vec![]),
            )
            .await
            .unwrap();
        folder_repository
            .create(make_folder("Folder", priorities[1].clone()))
            .await
            .unwrap();
        card_repository
            .create(make_card("Card", priorities[2].clone()))
            .await
            .unwrap();

        // Act

        let results = search_repository
            .search(&[], sort(SearchSortColumn::Type, SortDirection::Asc), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Card", "Folder", "Asset"], names(&results));
    }

    #[tokio::test]
    async fn search_sort_by_due_keeps_elements_without_due_date_last_in_both_directions() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let card_review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let priorities = ascending_priorities(3);
        let due_dates = [None, Some(Duration::days(5)), Some(Duration::days(1))];
        for ((name, due_in), priority) in ["None", "Later", "Sooner"]
            .into_iter()
            .zip(due_dates)
            .zip(priorities)
        {
            let card = make_card(name, priority);
            let card_id = card.meta.element_id.id();
            card_repository.create(card).await.unwrap();
            if let Some(due_in) = due_in {
                card_review_repository
                    .upsert(&CardReview {
                        card_id,
                        due: Utc::now() + due_in,
                        stability: 1.0,
                        stability_fast: 1.0,
                        difficulty: 1.0,
                        reps: 0,
                        lapses: 0,
                        state: CardState::New,
                        last_reviewed: None,
                        scheduled_days: 0,
                        learning_steps: 0,
                    })
                    .await
                    .unwrap();
            }
        }

        // Act

        let ascending = search_repository
            .search(&[], sort(SearchSortColumn::Due, SortDirection::Asc), None)
            .await
            .unwrap();
        let descending = search_repository
            .search(&[], sort(SearchSortColumn::Due, SortDirection::Desc), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Sooner", "Later", "None"], names(&ascending));
        assert_eq!(vec!["Later", "Sooner", "None"], names(&descending));
    }

    #[tokio::test]
    async fn search_sort_by_priority_descending_puts_back_of_queue_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let priorities = ascending_priorities(2);
        for (name, priority) in ["Front", "Back"].into_iter().zip(priorities) {
            folder_repository
                .create(make_folder(name, priority))
                .await
                .unwrap();
        }

        // Act

        let results = search_repository
            .search(
                &[],
                sort(SearchSortColumn::Priority, SortDirection::Desc),
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Back", "Front"], names(&results));
        assert_eq!(2, results[0].priority.position);
    }

    #[tokio::test]
    async fn search_sort_with_same_name_falls_back_to_priority_order() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let priorities = ascending_priorities(2);
        let front = make_folder("Same", priorities[0].clone());
        let back = make_folder("Same", priorities[1].clone());
        let front_id = front.meta.element_id;
        folder_repository.create(back).await.unwrap();
        folder_repository.create(front).await.unwrap();

        // Act

        let results = search_repository
            .search(&[], sort(SearchSortColumn::Name, SortDirection::Desc), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(front_id, results[0].element_id);
    }

    #[tokio::test]
    async fn search_default_sort_orders_by_name_ascending() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let priorities = ascending_priorities(2);
        for (name, priority) in ["Zebra", "Apple"].into_iter().zip(priorities) {
            folder_repository
                .create(make_folder(name, priority))
                .await
                .unwrap();
        }

        // Act

        let results = search_repository
            .search(&[], SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Apple", "Zebra"], names(&results));
    }

    #[tokio::test]
    async fn matching_ids_name_filter_returns_only_matching_ids() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let matching = make_folder("Philosophy Backlog", FractionalIndex::default());
        let other = make_folder(
            "Chemistry",
            FractionalIndex::new_after(&FractionalIndex::default()),
        );
        let matching_id = matching.meta.element_id;
        folder_repository.create(matching).await.unwrap();
        folder_repository.create(other).await.unwrap();

        let filters = vec![ElementFilter::Name {
            id: Uuid::new_v4(),
            operator: StringFilterOperator::Contains,
            value: "philo".into(),
        }];

        // Act

        let ids = search_repository.matching_ids(&filters).await.unwrap();

        // Assert

        assert_eq!(HashSet::from([matching_id]), ids);
    }

    #[tokio::test]
    async fn matching_ids_priority_filter_excludes_out_of_range_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;

        let pos_a = FractionalIndex::default();
        let pos_b = FractionalIndex::new_after(&pos_a);
        let pos_c = FractionalIndex::new_after(&pos_b);
        let second = make_folder("B", pos_b);
        let second_id = second.meta.element_id;
        folder_repository
            .create(make_folder("A", pos_a))
            .await
            .unwrap();
        folder_repository.create(second).await.unwrap();
        folder_repository
            .create(make_folder("C", pos_c))
            .await
            .unwrap();

        // position 1 -> percentile 0%, position 2 -> percentile 50%, position 3 -> percentile 100%
        let filters = vec![ElementFilter::Priority {
            id: Uuid::new_v4(),
            operator: RangeFilterOperator::Between,
            min: 50,
            max: 80,
        }];

        // Act

        let ids = search_repository.matching_ids(&filters).await.unwrap();

        // Assert

        assert_eq!(HashSet::from([second_id]), ids);
    }

    /// A reviewed card, a new card and a folder, in that priority order, returning the reviewed card's id.
    async fn create_reviewed_and_new_card(
        scope: &injector::injector_scope::InjectorScope<'_>,
    ) -> ElementId {
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let card_review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let priorities = ascending_priorities(3);
        let reviewed = make_card("Reviewed", priorities[0].clone());
        let reviewed_id = reviewed.meta.element_id;
        for (card, lapses, last_reviewed) in [
            (reviewed, 4, Some(Utc::now())),
            (make_card("New", priorities[1].clone()), 0, None),
        ] {
            let card_id = card.meta.element_id.id();
            card_repository.create(card).await.unwrap();
            card_review_repository
                .upsert(&CardReview {
                    card_id,
                    due: Utc::now(),
                    stability: 1.0,
                    stability_fast: 1.0,
                    difficulty: 1.0,
                    reps: 0,
                    lapses,
                    state: CardState::New,
                    last_reviewed,
                    scheduled_days: 0,
                    learning_steps: 0,
                })
                .await
                .unwrap();
        }
        folder_repository
            .create(make_folder("Folder", priorities[2].clone()))
            .await
            .unwrap();
        reviewed_id
    }

    #[tokio::test]
    async fn search_returns_status_dates_and_lapses() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;

        // Act

        let results = search_repository
            .search(
                &[],
                sort(SearchSortColumn::Priority, SortDirection::Asc),
                None,
            )
            .await
            .unwrap();

        // Assert

        let [reviewed, new, folder] = results.as_slice() else {
            panic!("expected three results");
        };
        assert_eq!(Some(ElementStatus::Active), reviewed.status);
        assert_eq!(Some(4), reviewed.lapses);
        assert!(reviewed.last_reviewed.is_some());
        assert_eq!(None, new.last_reviewed);
        assert_eq!((None, None), (folder.status, folder.lapses));
    }

    #[tokio::test]
    async fn search_last_reviewed_filter_never_returns_new_cards_without_folders() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        let filter = |operator| {
            [ElementFilter::LastReviewedDate {
                id: Uuid::new_v4(),
                operator,
                days: None,
                from: None,
                to: None,
            }]
        };

        // Act

        let never = search_repository
            .search(
                &filter(DateFilterOperator::Never),
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();
        let today = search_repository
            .search(
                &filter(DateFilterOperator::Today),
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["New"], names(&never));
        assert_eq!(vec!["Reviewed"], names(&today));
    }

    #[tokio::test]
    async fn search_reviewed_filter_returns_live_elements_reviewed_on_the_day() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let trash_repository = scope.resolve::<dyn TrashRepository>().await;
        let log_repository = scope.resolve::<dyn CardReviewLogRepository>().await;
        let priorities = ascending_priorities(5);
        let day = Utc::now() - Duration::days(10);
        let reviewed_on = local_date_of(day);
        let mut ids = Vec::new();
        for (name, priority, reviews) in [
            ("Reviewed since", &priorities[0], vec![day, Utc::now()]),
            ("Another day", &priorities[1], vec![Utc::now()]),
            ("Trashed", &priorities[2], vec![day]),
            ("Deleted", &priorities[3], vec![day]),
            ("New", &priorities[4], vec![]),
        ] {
            let card = make_card(name, priority.clone());
            let id = card.meta.element_id;
            ids.push(id);
            card_repository.create(card).await.unwrap();
            for reviewed_at in reviews {
                log_repository
                    .create(&CardReviewLog {
                        id: Uuid::new_v4(),
                        card_id: Some(id.id()),
                        reviewed_at,
                        rating: Rating::Good,
                        duration_ms: None,
                    })
                    .await
                    .unwrap();
            }
        }
        trash_repository.trash(ids[2], Utc::now()).await.unwrap();
        meta_repository.delete(ids[3]).await.unwrap();
        let filter = |operator, from| {
            [ElementFilter::ReviewedDate {
                id: Uuid::new_v4(),
                operator,
                days: None,
                from,
                to: None,
            }]
        };

        // Act

        let on_day = search_repository
            .search(
                &filter(DateFilterOperator::On, Some(reviewed_on.to_string())),
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();
        let never = search_repository
            .search(
                &filter(DateFilterOperator::Never, None),
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Reviewed since"], names(&on_day));
        assert_eq!(vec!["New"], names(&never));
    }

    #[tokio::test]
    async fn search_reviewed_filter_returns_learning_assets_reviewed_on_the_day() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let learning_asset_repository = scope.resolve::<dyn LearningAssetRepository>().await;
        let log_repository = scope
            .resolve::<dyn LearningAssetReviewLogRepository>()
            .await;
        let priorities = ascending_priorities(4);
        let day = Utc::now() - Duration::days(10);
        for (name, priority, reviewed_at, action, duration_ms) in [
            ("Next", &priorities[0], day, LearningAssetAction::Next, None),
            (
                "Finished in a session",
                &priorities[1],
                day,
                LearningAssetAction::Finish,
                Some(1_000),
            ),
            (
                "Finished outside one",
                &priorities[2],
                day,
                LearningAssetAction::Finish,
                None,
            ),
            (
                "Another day",
                &priorities[3],
                Utc::now(),
                LearningAssetAction::Next,
                None,
            ),
        ] {
            let learning_asset = make_learning_asset(name, priority.clone());
            let id = learning_asset.meta.element_id.id();
            learning_asset_repository
                .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
                .await
                .unwrap();
            log_repository
                .create(&LearningAssetReviewLog {
                    id: Uuid::new_v4(),
                    element_id: Some(id),
                    reviewed_at,
                    action,
                    duration_ms,
                })
                .await
                .unwrap();
        }

        // Act

        let actual = search_repository
            .search(
                &[ElementFilter::ReviewedDate {
                    id: Uuid::new_v4(),
                    operator: DateFilterOperator::On,
                    days: None,
                    from: Some(local_date_of(day).to_string()),
                    to: None,
                }],
                SearchSort::default(),
                None,
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Finished in a session", "Next"], names(&actual));
    }

    #[tokio::test]
    async fn search_lapses_filter_returns_only_cards_in_range() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        let filter = |min, max| {
            [ElementFilter::Lapses {
                id: Uuid::new_v4(),
                operator: RangeFilterOperator::Between,
                min,
                max,
            }]
        };

        // Act

        let open_ended = search_repository
            .search(&filter(1, None), SearchSort::default(), None)
            .await
            .unwrap();
        let bounded = search_repository
            .search(&filter(0, Some(3)), SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Reviewed"], names(&open_ended));
        assert_eq!(vec!["New"], names(&bounded));
    }

    #[tokio::test]
    async fn search_modified_date_filter_today_returns_elements_changed_today() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        let filters = [ElementFilter::ModifiedDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::Today,
            days: None,
            from: None,
            to: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(3, results.len());
    }

    #[tokio::test]
    async fn search_sort_by_new_columns_keeps_elements_without_a_value_last() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        let first_and_last = |column, direction| {
            let search_repository = search_repository.clone();
            async move {
                let results = search_repository
                    .search(&[], sort(column, direction), None)
                    .await
                    .unwrap();
                (results[0].name.clone(), results[2].name.clone())
            }
        };

        // Act

        let by_lapses = first_and_last(SearchSortColumn::Lapses, SortDirection::Desc).await;
        let by_status = first_and_last(SearchSortColumn::Status, SortDirection::Desc).await;
        let by_last_reviewed =
            first_and_last(SearchSortColumn::LastReviewed, SortDirection::Asc).await;

        // Assert

        let expected = ("Reviewed".to_string(), "Folder".to_string());
        assert_eq!(expected, by_lapses);
        assert_eq!(expected, by_status);
        assert_eq!(expected, by_last_reviewed);
    }

    #[tokio::test]
    async fn search_sort_by_joined_and_date_columns_returns_every_element_once() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;

        for column in [
            SearchSortColumn::StudyProfile,
            SearchSortColumn::Source,
            SearchSortColumn::Created,
            SearchSortColumn::Modified,
        ] {
            // Act

            let results = search_repository
                .search(&[], sort(column, SortDirection::Asc), None)
                .await
                .unwrap();

            // Assert

            assert_eq!(3, results.len());
        }
    }

    #[tokio::test]
    async fn effective_profile_ids_child_without_profile_returns_its_parents() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let profile_repository = scope.resolve::<dyn StudyProfileRepository>().await;
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let default_id = create_profile(&profile_repository, true).await;
        let profile_id = create_profile(&profile_repository, false).await;
        let priorities = ascending_priorities(3);
        let parent = make_folder("Parent", priorities[0].clone());
        let parent_id = parent.meta.element_id;
        let child = make_child_folder("Child", parent_id, priorities[1].clone());
        let child_id = child.meta.element_id;
        let other = make_folder("Other", priorities[2].clone());
        let other_id = other.meta.element_id;
        for folder in [parent, child, other] {
            folder_repository.create(folder).await.unwrap();
        }
        meta_repository
            .set_study_profile(parent_id, Some(profile_id))
            .await
            .unwrap();

        // Act

        let actual = search_repository.effective_profile_ids().await.unwrap();

        // Assert

        assert_eq!(Some(&profile_id), actual.get(&child_id.id()));
        assert_eq!(Some(&default_id), actual.get(&other_id.id()));
    }

    #[tokio::test]
    async fn search_name_filter_excluding_operators_return_the_other_elements() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        let filter = |operator, value: &str| {
            [ElementFilter::Name {
                id: Uuid::new_v4(),
                operator,
                value: value.into(),
            }]
        };
        let search = |filters: [ElementFilter; 1]| {
            let search_repository = search_repository.clone();
            async move {
                search_repository
                    .search(&filters, SearchSort::default(), None)
                    .await
                    .unwrap()
            }
        };

        // Act

        let not_containing = search(filter(StringFilterOperator::DoesNotContain, "VIEW")).await;
        let not_equal = search(filter(StringFilterOperator::DoesNotEqual, "new")).await;
        let not_filled_in = search(filter(StringFilterOperator::DoesNotContain, "")).await;

        // Assert

        assert_eq!(vec!["Folder", "New"], names(&not_containing));
        assert_eq!(vec!["Folder", "Reviewed"], names(&not_equal));
        assert_eq!(3, not_filled_in.len());
    }

    #[tokio::test]
    async fn search_range_filters_outside_return_what_lies_beyond_the_range() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        let lapses = |min, max| {
            [ElementFilter::Lapses {
                id: Uuid::new_v4(),
                operator: RangeFilterOperator::Outside,
                min,
                max,
            }]
        };
        // The three are at 0%, 50% and 100%.
        let priority = [ElementFilter::Priority {
            id: Uuid::new_v4(),
            operator: RangeFilterOperator::Outside,
            min: 40,
            max: 60,
        }];

        // Act

        let above = search_repository
            .search(&lapses(0, Some(3)), SearchSort::default(), None)
            .await
            .unwrap();
        let below = search_repository
            .search(&lapses(1, None), SearchSort::default(), None)
            .await
            .unwrap();
        let by_priority = search_repository
            .search(&priority, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Reviewed"], names(&above));
        assert_eq!(vec!["New"], names(&below));
        assert_eq!(vec!["Folder", "Reviewed"], names(&by_priority));
    }

    #[tokio::test]
    async fn search_due_filter_never_returns_elements_without_due_date_but_no_folders() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_reviewed_and_new_card(&scope).await;
        scope
            .resolve::<dyn CardRepository>()
            .await
            .create(make_card("Unscheduled", FractionalIndex::default()))
            .await
            .unwrap();
        let filters = [ElementFilter::DueDate {
            id: Uuid::new_v4(),
            operator: DateFilterOperator::Never,
            days: None,
            from: None,
            to: None,
        }];

        // Act

        let results = search_repository
            .search(&filters, SearchSort::default(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(vec!["Unscheduled"], names(&results));
    }

    fn basic_card(front: &str, back: &str) -> CardContent {
        let text = |text: &str| {
            format!(
                r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
            )
        };
        CardContent::basic(text(front), text(back))
    }

    /// Saves a card with `content`, due `due_in_days` from now.
    async fn create_card_due_in(
        scope: &injector::injector_scope::InjectorScope<'_>,
        name: &str,
        content: CardContent,
        due_in_days: i64,
    ) {
        let mut card = make_card(name, FractionalIndex::default());
        card.content = content;
        let card_id = card.meta.element_id.id();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        card_repository.create(card).await.unwrap();
        let card_review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        card_review_repository
            .upsert(&CardReview {
                card_id,
                due: Utc::now() + Duration::days(due_in_days),
                stability: 1.0,
                stability_fast: 1.0,
                difficulty: 1.0,
                reps: 0,
                lapses: 0,
                state: CardState::New,
                last_reviewed: None,
                scheduled_days: 0,
                learning_steps: 0,
            })
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn search_due_filter_past_operators_return_what_was_due_before() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        for (name, due_in_days) in [("A", -10), ("B", -3), ("C", 0), ("D", 3)] {
            let content = CardContent::basic("front", "back");
            create_card_due_in(&scope, name, content, due_in_days).await;
        }
        let search = |operator, days| {
            let search_repository = search_repository.clone();
            let filters = [ElementFilter::DueDate {
                id: Uuid::new_v4(),
                operator,
                days,
                from: None,
                to: None,
            }];
            async move {
                search_repository
                    .search(&filters, SearchSort::default(), None)
                    .await
                    .unwrap()
            }
        };

        // Act

        let overdue = search(DateFilterOperator::Overdue, None).await;
        let today_or_overdue = search(DateFilterOperator::TodayOrOverdue, None).await;
        let days_ago = search(DateFilterOperator::MoreThanDaysAgo, Some(3)).await;

        // Assert

        assert_eq!(vec!["A", "B"], names(&overdue));
        assert_eq!(vec!["A", "B", "C"], names(&today_or_overdue));
        assert_eq!(vec!["A"], names(&days_ago));
    }

    #[tokio::test]
    async fn search_content_filter_matches_text_on_either_side_ignoring_case() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        for (name, front, back) in [
            ("A", "100% Élan", "back"),
            ("B", "front", "an ÉLAN vital"),
            ("C", "elan", "100 percent"),
        ] {
            create_card_due_in(&scope, name, basic_card(front, back), 0).await;
        }
        folder_repository
            .create(make_folder("Folder", FractionalIndex::default()))
            .await
            .unwrap();
        let search = |operator, value: &str| {
            let search_repository = search_repository.clone();
            let filters = [ElementFilter::Content {
                id: Uuid::new_v4(),
                operator,
                value: value.into(),
            }];
            async move {
                search_repository
                    .search(&filters, SearchSort::default(), None)
                    .await
                    .unwrap()
            }
        };

        // Act

        let non_ascii = search(ContentFilterOperator::Contains, "élan").await;
        let wildcard = search(ContentFilterOperator::Contains, "100%").await;
        let excluded = search(ContentFilterOperator::DoesNotContain, "élan").await;
        let not_filled_in = search(ContentFilterOperator::Contains, " ").await;

        // Assert

        assert_eq!(vec!["A", "B"], names(&non_ascii));
        assert_eq!(vec!["A"], names(&wildcard));
        assert_eq!(vec!["C"], names(&excluded));
        assert_eq!(4, not_filled_in.len());
    }

    #[tokio::test]
    async fn matching_ids_content_filter_returns_only_elements_with_the_text() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let search_repository = scope.resolve::<dyn SearchRepository>().await;
        create_card_due_in(&scope, "A", basic_card("needle", "back"), 0).await;
        create_card_due_in(&scope, "B", basic_card("front", "back"), 0).await;
        let filters = [ElementFilter::Content {
            id: Uuid::new_v4(),
            operator: ContentFilterOperator::Contains,
            value: "Needle".into(),
        }];

        // Act

        let ids = search_repository.matching_ids(&filters).await.unwrap();

        // Assert

        assert_eq!(1, ids.len());
    }
}
