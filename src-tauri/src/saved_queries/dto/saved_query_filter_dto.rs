use serde::{Deserialize, Serialize};

use crate::saved_queries::entities::saved_query_filter::{ElementFilter, SavedQueryFilter};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SavedQueryFilterDto {
    pub index: i64,
    pub filter: ElementFilter,
}

impl From<SavedQueryFilter> for SavedQueryFilterDto {
    fn from(filter: SavedQueryFilter) -> Self {
        SavedQueryFilterDto {
            index: filter.index,
            filter: filter.filter,
        }
    }
}

impl From<SavedQueryFilterDto> for SavedQueryFilter {
    fn from(dto: SavedQueryFilterDto) -> Self {
        SavedQueryFilter {
            index: dto.index,
            filter: dto.filter,
        }
    }
}
