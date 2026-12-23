use serde::Deserialize;

use crate::saved_queries::dto::saved_query_filter_dto::SavedQueryFilterDto;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedQueryCreateRequestDto {
    pub name: String,
    pub filters: Vec<SavedQueryFilterDto>,
    #[serde(default)]
    pub sort: Option<SearchSort>,
    #[serde(default)]
    pub columns: Option<Vec<String>>,
}
