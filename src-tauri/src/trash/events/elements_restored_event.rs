use serde::Serialize;

use crate::elements::value_objects::element_id::ElementId;

/// Event name emitted when elements leave the trash, so the study queue can take in the due ones.
pub const ELEMENTS_RESTORED_EVENT: &str = "elementsRestored";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ElementsRestoredEventDto {
    /// Every element restored, descendants of the restored root included.
    pub element_ids: Vec<ElementId>,
}
