use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::recall::value_objects::recall_feedback::RecallPointKind;

/// Feedback on a reader's free recall of one section.
#[derive(Serialize, Deserialize, JsonSchema)]
pub struct RecallFeedback {
    /// One or two sentences to the reader: what they've got and the main gap, specific and honest,
    /// naming only what `points` lists.
    pub summary: String,
    /// The section's important ideas the reader covered, missed or got wrong.
    pub points: Vec<RecallFeedbackPoint>,
}

#[derive(Serialize, Deserialize, JsonSchema)]
pub struct RecallFeedbackPoint {
    pub kind: RecallPointKind,
    /// One short sentence to the reader that states the idea itself.
    pub point: String,
    /// The shortest whole sentences of the section supporting the point, copied word for word.
    pub quote: String,
}
