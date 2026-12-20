use fractional_index::FractionalIndex;
use serde::Deserialize;
use uuid::Uuid;

use crate::elements::extensions::into_element_id_ext::{
    IntoElementIdExt, IntoOptionalElementIdExt,
};
use crate::elements::value_objects::tree_entry::TreeEntry;

/// Read as a JSON array, so its fields are in the query's column order.
#[derive(Deserialize)]
pub struct TreeEntryRow {
    pub element_id: Uuid,
    pub element_type: String,
    pub name: String,
    /// Hex, as `FractionalIndex::to_string` writes it.
    pub position: String,
    pub parent_id: Option<Uuid>,
    pub parent_type: Option<String>,
}

impl From<TreeEntryRow> for TreeEntry {
    fn from(row: TreeEntryRow) -> Self {
        TreeEntry {
            element_id: (row.element_id, row.element_type).into_element_id(),
            parent: (row.parent_id, row.parent_type).into_element_id(),
            name: row.name,
            position: FractionalIndex::from_string(&row.position)
                .expect("Invalid fractional index"),
        }
    }
}
