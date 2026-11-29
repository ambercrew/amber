use async_trait::async_trait;

use crate::saved_searches::value_objects::element_scope::ElementScope;
use crate::study::services::profile_resolution_service::ProfileResolutionError;
use crate::study::value_objects::due_element::DueElement;

#[async_trait]
pub trait DueElementsService: Send + Sync {
    /// Cards, learning_assets and extracts due on or before the end of the current local day,
    /// narrowed to `scope`'s matches when given, with each profile's new cards capped at its daily limit.
    async fn get_due_elements(
        &self,
        scope: Option<ElementScope>,
    ) -> Result<Vec<DueElement>, ProfileResolutionError>;
}
