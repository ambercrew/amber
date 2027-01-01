use chrono::{DateTime, Utc};
use rig::message::{AssistantContent, AssistantMessage, CallId, ToolName, UserContent};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::ai_integration::prompts::with_context_snippets;
use crate::ai_integration::value_objects::chat_picture::ChatPicture;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    id: Uuid,
    created_date: DateTime<Utc>,
    chat_id: Uuid,
    content: MessageContent,
}

impl Message {
    pub fn new(id: Option<Uuid>, chat_id: Uuid, content: MessageContent) -> Self {
        Self {
            id: id.unwrap_or(Uuid::new_v4()),
            created_date: Utc::now(),
            chat_id,
            content,
        }
    }

    pub fn new_unchecked(
        id: Uuid,
        created_date: DateTime<Utc>,
        chat_id: Uuid,
        content: MessageContent,
    ) -> Self {
        Self {
            id,
            chat_id,
            created_date,
            content,
        }
    }

    pub fn id(&self) -> Uuid {
        self.id
    }

    pub fn created_date(&self) -> DateTime<Utc> {
        self.created_date
    }

    pub fn chat_id(&self) -> Uuid {
        self.chat_id
    }

    pub fn content(&self) -> &MessageContent {
        &self.content
    }

    pub(in crate::ai_integration) fn content_mut(&mut self) -> &mut MessageContent {
        &mut self.content
    }

    /// `context_snippets` and `pictures` go with a human message.
    pub fn into_rig_message(
        self,
        context_snippets: &[String],
        pictures: Vec<ChatPicture>,
    ) -> rig::message::Message {
        use rig::message::Message;

        match self.content {
            MessageContent::Human(content) => {
                let text = with_context_snippets(&content, context_snippets, &pictures);
                // Pictures can be sent without a word, and providers refuse an empty text.
                let text = (!text.trim().is_empty()).then(|| UserContent::text(text));
                Message::User {
                    content: text
                        .into_iter()
                        .chain(pictures.into_iter().flat_map(ChatPicture::into_content))
                        .collect(),
                }
            }
            MessageContent::Document(DocumentContent { file_name }) => {
                Message::user(format!("I have uploaded the following file: {file_name}"))
            }
            MessageContent::Assistant(content) => Message::assistant(content),
            MessageContent::ToolCall(ToolCallContent {
                id,
                name,
                arguments,
                ..
            }) => Message::Assistant(AssistantMessage::new(vec![AssistantContent::ToolCall(
                rig::message::ToolCall::new(
                    CallId::from_wire(id),
                    rig::message::ToolFunction::new(tool_name(name), arguments),
                ),
            )])),
            MessageContent::ToolResult(ToolResultContent { id, name, text }) => {
                Message::tool_result(CallId::from_wire(id), tool_name(name), text)
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type", content = "value")]
pub enum MessageContent {
    Human(String),
    Document(DocumentContent),
    Assistant(String),
    ToolCall(ToolCallContent),
    ToolResult(ToolResultContent),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentContent {
    pub file_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolCallContent {
    pub(in crate::ai_integration) id: String,
    pub(in crate::ai_integration) name: String,
    pub(in crate::ai_integration) arguments: Value,
    /// Set on calls to tools that only run once the user approves them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(in crate::ai_integration) approval: Option<ToolApproval>,
    /// Whether its arguments were wrong, so it never ran and the user wasn't asked.
    #[serde(default)]
    pub(in crate::ai_integration) invalid: bool,
}

/// The user's decision on a tool call awaiting their approval.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolApproval {
    /// What the tool needs besides its arguments to run later, captured when the call was made.
    #[serde(default)]
    pub(in crate::ai_integration) context: Value,
    pub(in crate::ai_integration) status: ApprovalStatus,
    /// What the tool returned when it ran after being approved.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(in crate::ai_integration) output: Option<String>,
    /// Whether the user changed the call's arguments before approving it.
    #[serde(default)]
    pub(in crate::ai_integration) edited: bool,
    /// What the user wants changed, if they said so when rejecting it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(in crate::ai_integration) rejection_reason: Option<String>,
    /// When it was rejected, which tells apart calls rejected for the same reason.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(in crate::ai_integration) rejected_at: Option<DateTime<Utc>>,
}

impl ToolApproval {
    pub(in crate::ai_integration) fn pending(context: Value) -> Self {
        Self {
            context,
            status: ApprovalStatus::Pending,
            output: None,
            edited: false,
            rejection_reason: None,
            rejected_at: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResultContent {
    pub(in crate::ai_integration) id: String,
    #[serde(default)]
    pub(in crate::ai_integration) name: String,
    pub(in crate::ai_integration) text: String,
}

impl From<rig::message::ToolCall> for ToolCallContent {
    fn from(tool_call: rig::message::ToolCall) -> Self {
        Self {
            id: tool_call.id.wire().into_owned(),
            arguments: tool_call.function.arguments_value(),
            name: tool_call.function.name.to_string(),
            approval: None,
            // Not JSON, or cut short: rig refuses it, keeping what it could read as the arguments.
            invalid: tool_call.function.invalid_arguments.is_some(),
        }
    }
}

impl From<rig::message::ToolResult> for ToolResultContent {
    fn from(tool_result: rig::message::ToolResult) -> Self {
        // Tools return structs, which rig hands over as JSON.
        let text = tool_result
            .content
            .into_iter()
            .find_map(|content| match content {
                rig::message::ToolResultContent::Text(text) => Some(text.text),
                rig::message::ToolResultContent::Json { value } => Some(value.to_string()),
                _ => None,
            })
            .unwrap_or_else(|| "Tool called successfully".to_string());

        Self {
            id: tool_result.call.wire().into_owned(),
            name: tool_result.name.to_string(),
            text,
        }
    }
}

/// Results stored before tool names were saved have none, and rig needs one.
fn tool_name(name: String) -> ToolName {
    ToolName::new(name).unwrap_or_else(|_| ToolName::new("tool").expect("a non-empty name"))
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use rig::message::{ToolCall, ToolFunction, ToolResult};

    use super::*;

    #[test]
    fn tool_result_from_a_struct_kept_as_json() {
        // Arrange

        let result = ToolResult {
            call: CallId::from_wire("id"),
            name: ToolName::new("read_element").unwrap(),
            content: vec![rig::message::ToolResultContent::Json {
                value: serde_json::json!({ "text": "Read" }),
            }],
            is_error: false,
        };

        // Act

        let actual = ToolResultContent::from(result);

        // Assert

        assert_eq!(r#"{"text":"Read"}"#, actual.text);
    }

    #[test]
    fn tool_call_malformed_arguments_marked_invalid() {
        // Arrange

        let calls = [r#"{"front":"Q","back":"A"#, r#"{"front":"Q","back":"A"}"#].map(|arguments| {
            let name = ToolName::new("create_card").unwrap();
            ToolCall::from_wire("id", ToolFunction::parse(name, arguments))
        });

        // Act

        let actual = calls.map(|call| ToolCallContent::from(call).invalid);

        // Assert

        assert_eq!([true, false], actual);
    }

    #[test]
    fn into_rig_message_human_with_context_snippets_folded_snippets_into_text() {
        // Arrange

        let message = Message::new(
            None,
            Uuid::new_v4(),
            MessageContent::Human("What does this mean?".to_string()),
        );

        // Act

        let actual = message.into_rig_message(&["Selected passage".to_string()], Vec::new());

        // Assert

        let rig::message::Message::User { content } = actual else {
            panic!("Expected a user message");
        };
        let Some(UserContent::Text(text)) = content.first() else {
            panic!("Expected text content");
        };
        assert!(text.text.contains("What does this mean?"));
        assert!(text.text.contains("Selected passage"));
    }

    #[test]
    fn into_rig_message_human_without_context_snippets_did_not_add_context_section() {
        // Arrange

        let message = Message::new(
            None,
            Uuid::new_v4(),
            MessageContent::Human("What does this mean?".to_string()),
        );

        // Act

        let actual = message.into_rig_message(&[], Vec::new());

        // Assert

        let rig::message::Message::User { content } = actual else {
            panic!("Expected a user message");
        };
        let Some(UserContent::Text(text)) = content.first() else {
            panic!("Expected text content");
        };
        assert_eq!(text.text, "What does this mean?");
    }
}
