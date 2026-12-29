use serde::Deserialize;

use crate::saved_queries::dto::element_scope_request_dto::ElementScopeRequestDto;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DueElementsRequestDto {
    pub study_scope: Option<ElementScopeRequestDto>,
    #[serde(default)]
    pub days_ahead: Option<u32>,
}
