use chrono::{DateTime, Utc};
use serde::Deserialize;
use uuid::Uuid;

/// Read as a JSON array, so its fields are in the query's column order.
#[derive(Debug, Clone, Deserialize)]
pub struct SearchRow {
    pub element_id: Uuid,
    pub element_type: String,
    pub name: String,
    pub due: Option<DateTime<Utc>>,
}
