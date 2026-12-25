use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveToolApprovalRequestDto {
    pub message_id: Uuid,
    pub decision: ApprovalDecision,
}

/// What the user decided about a tool call needing their approval.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ApprovalDecision {
    Approve {
        /// The call's arguments as the user edited them; absent when they left them as they were.
        #[serde(default)]
        arguments: Option<Value>,
    },
    Reject {
        /// What the user wants changed, told to the model.
        #[serde(default)]
        reason: Option<String>,
    },
    /// Has a rejected call await approval again.
    UndoRejection,
}
