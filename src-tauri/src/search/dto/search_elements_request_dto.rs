use serde::Deserialize;

use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchElementsRequestDto {
    pub filters: Vec<ElementFilter>,
    #[serde(default)]
    pub sort: SearchSort,
    /// Caps the result count, keeping the first matches in `sort` order.
    #[serde(default)]
    pub limit: Option<u32>,
    /// Resolves each result's study profile, which walks the whole tree.
    #[serde(default)]
    pub include_study_profile: bool,
}
