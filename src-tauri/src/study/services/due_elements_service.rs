use async_trait::async_trait;

use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::study::services::profile_resolution_service::ProfileResolutionError;
use crate::study::value_objects::due_element::DueElement;

#[async_trait]
pub trait DueElementsService: Send + Sync {
    /// Cards, learning_assets and extracts due on or before the end of the current local day,
    /// narrowed to `scope`'s matches when given, with each profile's new cards capped at its daily limit.
    /// `days_ahead` adds what's due up to that many days after today, day by day, leaving out new cards and what was studied today.
    async fn get_due_elements(
        &self,
        scope: Option<ElementScope>,
        days_ahead: Option<u32>,
    ) -> Result<Vec<DueElement>, ProfileResolutionError>;
}
