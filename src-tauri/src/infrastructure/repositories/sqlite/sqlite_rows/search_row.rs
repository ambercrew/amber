use chrono::{DateTime, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::study::value_objects::element_status::ElementStatus;

/// Read as a JSON array, so its fields are in the query's column order.
#[derive(Debug, Clone, Deserialize)]
pub struct SearchRow {
    pub element_id: Uuid,
    pub element_type: String,
    pub name: String,
    pub due: Option<DateTime<Utc>>,
    pub status: Option<ElementStatus>,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub last_reviewed: Option<DateTime<Utc>>,
    pub lapses: Option<i64>,
    pub bibliographical_source_id: Option<Uuid>,
}
