use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

use crate::saved_queries::entities::saved_query::SavedQuery;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedQueryResponseDto {
    pub id: Uuid,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub name: String,
    pub sort: Option<SearchSort>,
    pub columns: Option<Vec<String>>,
}

impl From<SavedQuery> for SavedQueryResponseDto {
    fn from(saved_query: SavedQuery) -> Self {
        SavedQueryResponseDto {
            id: saved_query.id,
            created_at: saved_query.created_at,
            modified_at: saved_query.modified_at,
            name: saved_query.name,
            sort: saved_query.sort,
            columns: saved_query.columns,
        }
    }
}
