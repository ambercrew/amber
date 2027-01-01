use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

use crate::ai_integration::entities::message::{Message, MessageContent};
use crate::ai_integration::tools::app_tools::{ApprovalMarkdown, ToolCallDescription};
use crate::assets::value_objects::asset_id::AssetId;
use crate::elements::value_objects::element_id::ElementId;

/// A `Message` with the context snippets it was sent with, which live in their own table, so it's
/// only assembled where snippets are shown (a chat), not on every fetch.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageResponseDto {
    id: Uuid,
    created_date: DateTime<Utc>,
    chat_id: Uuid,
    content: MessageContent,
    context_snippets: Vec<String>,
    /// Sent with the message.
    pictures: Vec<AssetId>,
    /// Where a tool call's change lands; never stored.
    #[serde(skip_serializing_if = "Option::is_none")]
    tool_location: Option<ElementId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    approval_markdown: Option<String>,
    /// Added by the tool once an approved call ran; never stored.
    #[serde(skip_serializing_if = "Option::is_none")]
    approval_result_markdown: Option<String>,
    /// What was open when a call awaiting approval was made; never stored.
    #[serde(skip_serializing_if = "Option::is_none")]
    approval_open_element: Option<ElementId>,
}

impl MessageResponseDto {
    pub fn new(
        message: Message,
        context_snippets: Vec<String>,
        pictures: Vec<AssetId>,
        description: ToolCallDescription,
    ) -> Self {
        let (approval_markdown, approval_result_markdown) = match description.approval {
            Some(ApprovalMarkdown { request, result }) => (Some(request), result),
            None => (None, None),
        };
        let mut content = message.content().clone();
        // Never shown, and what the AI read or found can be long.
        if let MessageContent::ToolResult(result) = &mut content {
            result.text.clear();
        }
        Self {
            id: message.id(),
            created_date: message.created_date(),
            chat_id: message.chat_id(),
            content,
            context_snippets,
            pictures,
            tool_location: description.location,
            approval_markdown,
            approval_result_markdown,
            approval_open_element: description.open_element,
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::ai_integration::entities::message::ToolResultContent;

    use super::*;

    #[test]
    fn new_tool_result_left_out_its_text() {
        // Arrange

        let result = |text: &str| {
            MessageContent::ToolResult(ToolResultContent {
                id: "tc-1".to_string(),
                name: "read_element".to_string(),
                text: text.to_string(),
            })
        };
        let message = Message::new(None, Uuid::new_v4(), result("A whole chapter"));

        // Act

        let actual = MessageResponseDto::new(
            message,
            Vec::new(),
            Vec::new(),
            ToolCallDescription::default(),
        );

        // Assert

        assert_eq!(result(""), actual.content);
    }
}
