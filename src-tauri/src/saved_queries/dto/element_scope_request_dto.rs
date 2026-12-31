use serde::Deserialize;
use uuid::Uuid;

use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::search::value_objects::search_sort::SearchSort;

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ElementScopeRequestDto {
    SavedQuery {
        saved_query_id: Uuid,
    },
    Custom {
        filters: Vec<ElementFilter>,
        #[serde(default)]
        sort: Option<SearchSort>,
    },
}

impl From<ElementScopeRequestDto> for ElementScope {
    fn from(dto: ElementScopeRequestDto) -> Self {
        match dto {
            ElementScopeRequestDto::SavedQuery { saved_query_id } => {
                ElementScope::SavedQuery(saved_query_id)
            }
            ElementScopeRequestDto::Custom { filters, sort } => {
                ElementScope::Custom { filters, sort }
            }
        }
    }
}
