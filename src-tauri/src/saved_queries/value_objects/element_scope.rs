use uuid::Uuid;

use crate::saved_queries::entities::saved_query_filter::ElementFilter;
use crate::search::value_objects::search_sort::SearchSort;

/// Narrows a search or the due queue to elements matching a saved query or unsaved filters.
#[derive(Debug, Clone, PartialEq)]
pub enum ElementScope {
    SavedQuery(Uuid),
    Custom {
        filters: Vec<ElementFilter>,
        /// The order a content search lists the elements in; studying has its own.
        sort: Option<SearchSort>,
    },
}
