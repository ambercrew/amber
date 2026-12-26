use chrono::{DateTime, Utc};

use crate::elements::value_objects::element_id::ElementId;

/// What a spread of due dates did to one element, for undoing it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SpreadDue {
    pub element_id: ElementId,
    pub previous: DateTime<Utc>,
    /// The due date the spread gave it.
    pub spread: DateTime<Utc>,
}
