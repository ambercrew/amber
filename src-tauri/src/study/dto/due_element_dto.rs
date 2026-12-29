use chrono::{DateTime, Utc};
use serde::Serialize;

use crate::elements::value_objects::element_id::ElementId;
use crate::study::value_objects::due_element::DueElement;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DueElementDto {
    pub element_id: ElementId,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ahead_of: Option<DateTime<Utc>>,
}

impl From<DueElement> for DueElementDto {
    fn from(element: DueElement) -> Self {
        Self {
            element_id: element.element_id,
            title: element.name,
            ahead_of: element.ahead_of,
        }
    }
}
