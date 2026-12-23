use uuid::Uuid;

use crate::saved_queries::entities::saved_query_filter::ElementFilter;

/// Narrows a search or the due queue to elements matching a saved query or unsaved filters.
#[derive(Debug, Clone, PartialEq)]
pub enum ElementScope {
    SavedQuery(Uuid),
    Custom(Vec<ElementFilter>),
}
