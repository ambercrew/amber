use serde::Deserialize;
use uuid::Uuid;

use crate::saved_searches::entities::saved_search_filter::ElementFilter;
use crate::saved_searches::value_objects::element_scope::ElementScope;

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ElementScopeRequestDto {
    SavedSearch { saved_search_id: Uuid },
    Custom { filters: Vec<ElementFilter> },
}

impl From<ElementScopeRequestDto> for ElementScope {
    fn from(dto: ElementScopeRequestDto) -> Self {
        match dto {
            ElementScopeRequestDto::SavedSearch { saved_search_id } => {
                ElementScope::SavedSearch(saved_search_id)
            }
            ElementScopeRequestDto::Custom { filters } => ElementScope::Custom(filters),
        }
    }
}
