use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::elements::value_objects::reading_position::ReadingPosition;

/// The AI's feedback on an attempt, keeping only the points whose quote is in the section.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallFeedback {
    pub summary: String,
    pub points: Vec<RecallFeedbackPoint>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallFeedbackPoint {
    pub kind: RecallPointKind,
    /// The idea itself, in one sentence to the reader.
    pub point: String,
    /// The section's words supporting the point.
    pub quote: String,
    /// The block the quote starts in.
    pub position: ReadingPosition,
}

#[derive(Serialize, Deserialize, JsonSchema, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum RecallPointKind {
    /// An important idea the reader recalled correctly.
    Covered,
    /// An important idea the reader left out.
    Missed,
    /// Something the reader wrote that the section contradicts.
    Incorrect,
}
