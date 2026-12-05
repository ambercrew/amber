use serde::Deserialize;
use uuid::Uuid;

use crate::elements::value_objects::reading_position::ReadingPosition;

/// A section of a learning asset, from its heading (`start`) to its last block (`end`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallSectionRequestDto {
    pub learning_asset_id: Uuid,
    pub heading: String,
    pub start: ReadingPosition,
    pub end: ReadingPosition,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallFeedbackRequestDto {
    pub section: RecallSectionRequestDto,
    pub answer: String,
    /// What the reader wrote in their earlier tries at this section, oldest first.
    pub earlier_answers: Vec<String>,
}
