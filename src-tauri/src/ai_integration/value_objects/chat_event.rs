use crate::ai_integration::entities::message::{ToolCallContent, ToolResultContent};

/// Something that happens while the AI answers in the chat.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChatEvent {
    Text(String),
    /// Comes before the tool runs.
    ToolCall(ToolCallContent),
    ToolResult(ToolResultContent),
}
