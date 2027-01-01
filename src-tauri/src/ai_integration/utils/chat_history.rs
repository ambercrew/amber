//! A chat's saved messages as the model is sent them.

use std::collections::HashMap;

use uuid::Uuid;

use crate::ai_integration::entities::message::{
    Message, MessageContent, ToolApproval, ToolCallContent, ToolResultContent,
};
use crate::ai_integration::prompts::{
    INTERRUPTED_RESULT_TEXT, OLD_RESULT_TEXT, approval_result_text,
};
use crate::ai_integration::value_objects::chat_picture::ChatPicture;

/// The longest result kept from before the last turn; only searches and reads return more.
const MAX_OLD_RESULT_BYTES: usize = 500;

/// The messages to send before a new prompt, each with the snippets and pictures attached to it.
pub fn chat_history(
    messages: Vec<Message>,
    snippets_by_message: &HashMap<Uuid, Vec<String>>,
    mut pictures_by_message: HashMap<Uuid, Vec<ChatPicture>>,
) -> Vec<rig::message::Message> {
    let messages = without_old_results(with_interrupted_results(messages));
    let messages = with_current_approval_statuses(messages)
        .into_iter()
        .map(|message| {
            let snippets = snippets_by_message.get(&message.id());
            let pictures = pictures_by_message
                .remove(&message.id())
                .unwrap_or_default();
            message.into_rig_message(snippets.map_or(&[], Vec::as_slice), pictures)
        })
        .collect();
    merge_consecutive_assistant_messages(messages)
}

/// Adds a result to each call saved without one, at the end of its turn, as providers refuse a chat with a call
/// left unanswered. Goes before `with_current_approval_statuses`, which corrects those awaiting approval.
fn with_interrupted_results(messages: Vec<Message>) -> Vec<Message> {
    let mut answered = Vec::with_capacity(messages.len());
    let mut unanswered: Vec<Message> = Vec::new();

    for message in messages {
        match message.content() {
            MessageContent::ToolCall(call) => unanswered.push(Message::new(
                None,
                message.chat_id(),
                MessageContent::ToolResult(ToolResultContent {
                    id: call.id.clone(),
                    name: call.name.clone(),
                    text: INTERRUPTED_RESULT_TEXT.to_string(),
                }),
            )),
            MessageContent::ToolResult(result) => unanswered.retain(|missing| {
                !matches!(missing.content(), MessageContent::ToolResult(missing) if missing.id == result.id)
            }),
            MessageContent::Human(_) | MessageContent::Document(_) => {
                answered.append(&mut unanswered);
            }
            MessageContent::Assistant(_) => {}
        }
        answered.push(message);
    }

    answered.append(&mut unanswered);
    answered
}

/// Rewrites the result of each call awaiting approval to where it now stands, so the
/// model knows which calls the user approved or rejected since.
fn with_current_approval_statuses(mut messages: Vec<Message>) -> Vec<Message> {
    let approvals: HashMap<String, ToolApproval> = messages
        .iter()
        .filter_map(|message| match message.content() {
            MessageContent::ToolCall(ToolCallContent {
                id,
                approval: Some(approval),
                ..
            }) => Some((id.clone(), approval.clone())),
            _ => None,
        })
        .collect();

    for message in &mut messages {
        if let MessageContent::ToolResult(result) = message.content_mut()
            && let Some(approval) = approvals.get(&result.id)
        {
            result.text = approval_result_text(approval);
        }
    }

    messages
}

/// Cuts the long tool results from before the last turn in `messages`, whose prompt is the last human one.
/// Goes before `with_current_approval_statuses`, or a long rejection would read as a call to repeat.
fn without_old_results(mut messages: Vec<Message>) -> Vec<Message> {
    let last_turn = messages
        .iter()
        .rposition(|message| matches!(message.content(), MessageContent::Human(_)))
        .unwrap_or(0);
    for message in &mut messages[..last_turn] {
        if let MessageContent::ToolResult(result) = message.content_mut()
            && result.text.len() > MAX_OLD_RESULT_BYTES
        {
            result.text = OLD_RESULT_TEXT.to_string();
        }
    }
    messages
}

/// Merges a turn's text and tool calls, each stored as its own message, back into one assistant message, as
/// providers require a tool-calling message to be followed straight away by its tool results.
fn merge_consecutive_assistant_messages(
    messages: Vec<rig::message::Message>,
) -> Vec<rig::message::Message> {
    let mut merged: Vec<rig::message::Message> = Vec::with_capacity(messages.len());

    for message in messages {
        match (merged.last_mut(), message) {
            (
                Some(rig::message::Message::Assistant(previous)),
                rig::message::Message::Assistant(next),
            ) => previous.content.extend(next.content),
            (_, message) => merged.push(message),
        }
    }

    merged
}

#[cfg(test)]
mod tests {
    use rig::message::{
        AssistantContent, AssistantMessage, CallId, Message as RigMessage, ToolName, UserContent,
    };

    use crate::ai_integration::entities::message::ApprovalStatus;

    use super::*;

    #[test]
    fn with_current_approval_statuses_approved_call_rewrote_its_tool_result_to_its_output() {
        // Arrange

        let chat_id = Uuid::new_v4();
        let approved = ToolApproval {
            status: ApprovalStatus::Approved,
            output: Some("Card created.".to_string()),
            ..ToolApproval::pending(serde_json::Value::Null)
        };
        let messages = vec![
            Message::new(
                None,
                chat_id,
                MessageContent::ToolCall(ToolCallContent {
                    id: "tc-1".to_string(),
                    name: "create_card".to_string(),
                    arguments: serde_json::json!({}),
                    approval: Some(approved.clone()),
                    invalid: false,
                }),
            ),
            Message::new(
                None,
                chat_id,
                MessageContent::ToolResult(ToolResultContent {
                    id: "tc-1".to_string(),
                    name: "create_card".to_string(),
                    text: approval_result_text(&ToolApproval::pending(serde_json::Value::Null)),
                }),
            ),
        ];

        // Act

        let actual = with_current_approval_statuses(messages);

        // Assert

        let MessageContent::ToolResult(result) = actual[1].content() else {
            panic!("Expected a tool result message");
        };
        assert_eq!(approval_result_text(&approved), result.text);
    }

    #[test]
    fn chat_history_calls_left_without_results_answered_them_before_the_next_prompt() {
        // Arrange

        let chat_id = Uuid::new_v4();
        let call = |id: &str, approval| {
            MessageContent::ToolCall(ToolCallContent {
                id: id.to_string(),
                name: "search_library".to_string(),
                arguments: serde_json::json!({}),
                approval,
                invalid: false,
            })
        };
        let pending = ToolApproval::pending(serde_json::Value::Null);
        let messages = [
            MessageContent::Human("First".to_string()),
            call("answered", None),
            call("interrupted", None),
            call("pending", Some(pending.clone())),
            MessageContent::ToolResult(ToolResultContent {
                id: "answered".to_string(),
                name: "search_library".to_string(),
                text: "Found".to_string(),
            }),
            MessageContent::Human("Second".to_string()),
            call("last", None),
        ]
        .map(|content| Message::new(None, chat_id, content))
        .to_vec();

        // Act

        let actual = chat_history(messages, &HashMap::new(), HashMap::new());

        // Assert

        let result = |id: &str, text: &str| {
            RigMessage::tool_result(
                CallId::from_wire(id),
                ToolName::new("search_library").unwrap(),
                text,
            )
        };
        assert_eq!(8, actual.len());
        assert_eq!(
            [
                result("answered", "Found"),
                result("interrupted", INTERRUPTED_RESULT_TEXT),
                result("pending", &approval_result_text(&pending)),
                RigMessage::user("Second"),
            ],
            actual[2..6]
        );
        assert_eq!(result("last", INTERRUPTED_RESULT_TEXT), actual[7]);
    }

    #[test]
    fn merge_consecutive_assistant_messages_multiple_tool_calls_merged_into_one_assistant_message()
    {
        // Arrange

        let messages = vec![
            RigMessage::User {
                content: vec![UserContent::text("Make three cards")],
            },
            RigMessage::Assistant(AssistantMessage::new(vec![AssistantContent::tool_call(
                "call-1",
                ToolName::new("create_card").unwrap(),
                serde_json::json!({}),
            )])),
            RigMessage::Assistant(AssistantMessage::new(vec![AssistantContent::tool_call(
                "call-2",
                ToolName::new("create_card").unwrap(),
                serde_json::json!({}),
            )])),
            RigMessage::Assistant(AssistantMessage::new(vec![AssistantContent::tool_call(
                "call-3",
                ToolName::new("create_card").unwrap(),
                serde_json::json!({}),
            )])),
            RigMessage::User {
                content: vec![UserContent::tool_result(
                    CallId::from_wire("call-1"),
                    ToolName::new("create_card").unwrap(),
                    vec![rig::message::ToolResultContent::text("ok")],
                )],
            },
            RigMessage::User {
                content: vec![UserContent::tool_result(
                    CallId::from_wire("call-2"),
                    ToolName::new("create_card").unwrap(),
                    vec![rig::message::ToolResultContent::text("ok")],
                )],
            },
            RigMessage::User {
                content: vec![UserContent::tool_result(
                    CallId::from_wire("call-3"),
                    ToolName::new("create_card").unwrap(),
                    vec![rig::message::ToolResultContent::text("ok")],
                )],
            },
        ];

        // Act

        let actual = merge_consecutive_assistant_messages(messages);

        // Assert

        assert_eq!(5, actual.len());
        let RigMessage::Assistant(AssistantMessage { content, .. }) = &actual[1] else {
            panic!("Expected an assistant message");
        };
        assert_eq!(3, content.len());
        for (item, expected_id) in content.iter().zip(["call-1", "call-2", "call-3"]) {
            let AssistantContent::ToolCall(tool_call) = item else {
                panic!("Expected a tool call");
            };
            assert_eq!(expected_id, tool_call.id.wire());
        }
    }

    #[test]
    fn merge_consecutive_assistant_messages_no_consecutive_assistants_left_messages_unchanged() {
        // Arrange

        let messages = vec![
            RigMessage::User {
                content: vec![UserContent::text("Hi")],
            },
            RigMessage::Assistant(AssistantMessage::new(vec![AssistantContent::text("Hello")])),
        ];

        // Act

        let actual = merge_consecutive_assistant_messages(messages.clone());

        // Assert

        assert_eq!(messages, actual);
    }

    #[test]
    fn without_old_results_long_ones_before_the_last_turn_cut_only_those() {
        // Arrange

        let chat_id = Uuid::new_v4();
        let result = |text: &str| {
            MessageContent::ToolResult(ToolResultContent {
                id: "tc".to_string(),
                name: "search_documents".to_string(),
                text: text.to_string(),
            })
        };
        let human = || MessageContent::Human("Prompt".to_string());
        let long = "a".repeat(MAX_OLD_RESULT_BYTES + 1);
        let messages = [
            human(),
            result(&long),
            result("short"),
            human(),
            result(&long),
        ]
        .map(|content| Message::new(None, chat_id, content))
        .to_vec();

        // Act

        let actual = without_old_results(messages);

        // Assert

        let contents: Vec<_> = actual
            .iter()
            .map(|message| message.content().clone())
            .collect();
        assert_eq!(
            vec![
                human(),
                result(OLD_RESULT_TEXT),
                result("short"),
                human(),
                result(&long)
            ],
            contents
        );
    }
}
