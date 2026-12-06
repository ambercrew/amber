use crate::recall::value_objects::recall_attempt_id::RecallAttemptId;
use crate::recall::value_objects::recall_feedback::RecallFeedback;

/// One try at writing a checkpoint's section down from memory.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecallAttempt {
    pub id: RecallAttemptId,
    pub text: String,
    /// The reader is done with it, so it's read-only and can't be fixed after looking at the text.
    pub finished: bool,
    pub feedback: Option<RecallFeedback>,
}
