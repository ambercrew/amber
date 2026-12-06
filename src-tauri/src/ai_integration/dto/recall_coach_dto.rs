use serde::Deserialize;
use uuid::Uuid;

use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::value_objects::recall_feedback::RecallFeedback;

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
    /// The reader's earlier tries at this section, oldest first.
    pub earlier_tries: Vec<EarlierRecallTryDto>,
}

/// An earlier try, with the feedback it got, so feedback on the next stays consistent with it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EarlierRecallTryDto {
    pub answer: String,
    pub feedback: Option<RecallFeedback>,
}
