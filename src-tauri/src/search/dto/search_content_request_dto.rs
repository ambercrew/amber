use serde::Deserialize;

use crate::saved_searches::dto::element_scope_request_dto::ElementScopeRequestDto;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchContentRequestDto {
    pub query: String,
    pub case_sensitive: bool,
    /// Only elements in this scope are searched; every live element when absent.
    #[serde(default)]
    pub scope: Option<ElementScopeRequestDto>,
}
