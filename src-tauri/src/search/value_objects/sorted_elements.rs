use crate::elements::value_objects::element_id::ElementId;
use crate::search::value_objects::search_sort::SearchSort;

/// Elements in a scope's order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SortedElements {
    pub element_ids: Vec<ElementId>,
    /// The scope's own sort; most recently modified first when `None`.
    pub sort: Option<SearchSort>,
}
