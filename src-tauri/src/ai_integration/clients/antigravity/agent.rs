use async_stream::try_stream;
use rig::message::{
    AssistantContent, DocumentSourceKind, Image, Message, MimeType, ToolResultContent, UserContent,
};
use rig::tool::{ToolContext, ToolSet};
use serde_json::{Value, json};
use tokio_stream::Stream;
use uuid::Uuid;

use crate::ai_integration::approval_hook::ApprovalHook;
use crate::ai_integration::clients::antigravity::conversation::{Conversation, Step};
use crate::ai_integration::clients::local_apps::history::with_history;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::clients::local_apps::tool_server::ToolOutput;
use crate::ai_integration::clients::provider_error::ProviderError;
use crate::ai_integration::entities::message::{
    ToolCallContent, ToolResultContent as SavedToolResult,
};
use crate::ai_integration::value_objects::chat_event::ChatEvent;

/// Far more than an answer needs, as Antigravity has no limit of its own.
const MAX_TOOL_CALLS: usize = 50;

/// Written after an answer that was cut off, rather than an error, which would drop what was written.
const CUT_OFF_NOTE: &str =
    "\n\n*Antigravity reached a limit and stopped here. Ask it to carry on.*";

/// Amber's tutor run by the user's Antigravity. Google allows an interface around it, but not using it as a
/// plain model for another app's agent, so unlike Claude Code it runs the turn itself:
/// https://antigravity.google/terms
pub struct AntigravityAgent {
    pub program: LocalProgram,
    pub model: String,
    pub instructions: String,
    pub tools: ToolSet,
}

impl AntigravityAgent {
    /// Answers `prompt`, running the tools it calls but those `approval_hook` holds back.
    pub fn stream(
        self,
        prompt: Message,
        history: Vec<Message>,
        approval_hook: ApprovalHook,
    ) -> impl Stream<Item = Result<ChatEvent, ProviderError>> + Send {
        try_stream! {
            let mut conversation = Conversation::start(
                &self.program,
                &self.model,
                &self.instructions,
                &self.tools.tool_definitions(),
                full_prompt(&history, &prompt),
            )
            .await?;
            let mut calls = 0;
            loop {
                match conversation.next().await? {
                    Step::Text(text) => yield ChatEvent::Text(text),
                    Step::ToolCall(request) => {
                        calls += 1;
                        if calls > MAX_TOOL_CALLS {
                            Err(ProviderError::Other(
                                "Antigravity kept calling tools without answering.".into(),
                            ))?;
                        }
                        let call = ToolCallContent {
                            id: Uuid::new_v4().to_string(),
                            name: request.name,
                            arguments: request.arguments,
                            approval: None,
                            invalid: false,
                        };
                        yield ChatEvent::ToolCall(call.clone());
                        let output = match approval_hook.held_back(&call.name, &call.arguments) {
                            Some(text) => ToolOutput { text, is_error: false },
                            None => run(&self.tools, &call).await,
                        };
                        yield ChatEvent::ToolResult(SavedToolResult {
                            id: call.id,
                            name: call.name,
                            text: output.text.clone(),
                        });
                        // Refused only if the run just ended, which the next step then tells.
                        let _ = request.output.send(output);
                    }
                    Step::CutOff => {
                        yield ChatEvent::Text(CUT_OFF_NOTE.into());
                        return;
                    }
                    Step::Done => return,
                }
            }
        }
    }
}

async fn run(tools: &ToolSet, call: &ToolCallContent) -> ToolOutput {
    let result = tools
        .execute(
            &call.name,
            call.arguments.to_string(),
            &mut ToolContext::default(),
        )
        .await;
    match result.error().or(result.refusal()) {
        Some(error) => ToolOutput {
            text: error.message().to_string(),
            is_error: true,
        },
        None => ToolOutput {
            text: result.output().render(),
            is_error: false,
        },
    }
}

/// The prompt with the conversation before it, then the pictures of both, each after the text that names it.
fn full_prompt(history: &[Message], prompt: &Message) -> Vec<Value> {
    let entries = history.iter().filter_map(history_entry).collect();
    let text = user_content(prompt)
        .iter()
        .filter_map(text_of)
        .collect::<Vec<_>>()
        .join("\n\n");
    let mut blocks = vec![text_block(&with_history(entries, &text))];
    for message in history.iter().chain([prompt]) {
        for pair in user_content(message).windows(2) {
            if let [UserContent::Text(label), UserContent::Image(image)] = pair
                && let Some(image) = image_block(image)
            {
                blocks.extend([text_block(&label.text), image]);
            }
        }
    }
    blocks
}

fn user_content(message: &Message) -> &[UserContent] {
    match message {
        Message::User { content } => content,
        _ => &[],
    }
}

fn text_of(content: &UserContent) -> Option<&str> {
    match content {
        UserContent::Text(text) => Some(&text.text),
        _ => None,
    }
}

fn text_block(text: &str) -> Value {
    json!({"type": "text", "text": text})
}

fn image_block(image: &Image) -> Option<Value> {
    let DocumentSourceKind::Base64(data) = &image.data else {
        return None;
    };
    let mime_type = image.media_type.as_ref()?.to_mime_type();
    Some(json!({"type": "image", "mimeType": mime_type, "data": data}))
}

/// A message with only what's worth reading again.
fn history_entry(message: &Message) -> Option<Value> {
    let (role, content): (_, Vec<Value>) = match message {
        Message::System { .. } => return None,
        Message::User { content } => (
            "user",
            content
                .iter()
                .filter_map(|content| match content {
                    UserContent::Text(text) => Some(json!({"text": text.text})),
                    UserContent::ToolResult(result) => {
                        Some(json!({"toolResult": tool_result_text(&result.content)}))
                    }
                    _ => None,
                })
                .collect(),
        ),
        Message::Assistant(message) => (
            "assistant",
            message
                .content
                .iter()
                .filter_map(|content| match content {
                    AssistantContent::Text(text) => Some(json!({"text": text.text})),
                    AssistantContent::ToolCall(call) => Some(json!({
                        "toolCall": call.function.name.to_string(),
                        "arguments": call.function.arguments_value(),
                    })),
                    _ => None,
                })
                .collect(),
        ),
    };
    Some(json!({"role": role, "content": content}))
}

fn tool_result_text(content: &[ToolResultContent]) -> String {
    content
        .iter()
        .filter_map(|content| match content {
            ToolResultContent::Text(text) => Some(text.text.clone()),
            ToolResultContent::Json { value } => Some(value.to_string()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[cfg(all(test, unix))]
mod tests {
    use std::collections::HashMap;

    use rig::tool::Tool;
    use schemars::JsonSchema;
    use serde::Deserialize;
    use tokio_stream::StreamExt;

    use crate::ai_integration::approval_hook::ArgumentsValidator;
    use crate::ai_integration::clients::local_apps::local_app::LocalApp;
    use crate::ai_integration::value_objects::chat_picture::ChatPicture;
    use crate::assets::entities::asset::Asset;
    use crate::assets::value_objects::asset_id::AssetId;
    use crate::test_utils::{create_temp_directory, create_test_program};

    use super::*;

    #[derive(Deserialize, JsonSchema)]
    struct Title {
        title: String,
    }

    /// Knows what no model can guess, so an answer with it shows the tool was run.
    struct SecretWord;

    impl Tool for SecretWord {
        const NAME: &'static str = "secret_word";
        type Args = Title;
        type Output = String;
        type Error = std::convert::Infallible;

        fn description(&self) -> String {
            "Tells a title's secret word.".into()
        }

        fn parameters(&self) -> Value {
            schemars::schema_for!(Title).to_value()
        }

        async fn call(
            &self,
            _context: &mut ToolContext,
            args: Self::Args,
        ) -> Result<Self::Output, Self::Error> {
            Ok(format!("{}-7731", args.title))
        }
    }

    fn agent(program: LocalProgram) -> AntigravityAgent {
        let mut tools = ToolSet::default();
        tools.add_tool(SecretWord);
        AntigravityAgent {
            program,
            model: "default".into(),
            instructions: "You are a tutor.".into(),
            tools,
        }
    }

    async fn events(
        program: LocalProgram,
        prompt: &str,
        approval_hook: ApprovalHook,
    ) -> Result<Vec<ChatEvent>, ProviderError> {
        agent(program)
            .stream(prompt.into(), Vec::new(), approval_hook)
            .collect()
            .await
    }

    fn text(events: &[ChatEvent]) -> String {
        events
            .iter()
            .filter_map(|event| match event {
                ChatEvent::Text(text) => Some(text.as_str()),
                _ => None,
            })
            .collect()
    }

    /// A stand-in for Antigravity that opens a session, then answers the prompt with `lines`.
    async fn fake_antigravity(lines: &[Value]) -> LocalProgram {
        let output: String = lines.iter().map(|line| format!("{line}\n")).collect();
        let file = create_temp_directory().await.join("output");
        std::fs::write(&file, output).unwrap();
        let script = format!(
            r#"read -r line; echo '{{"id":1,"result":{{}}}}'
read -r line; echo '{{"id":2,"result":{{"sessionId":"s1"}}}}'
read -r line; cat '{}'"#,
            file.display()
        );
        LocalProgram::at(LocalApp::Antigravity, create_test_program(&script).await)
    }

    #[tokio::test]
    async fn stream_answer_among_other_updates_returns_its_text() {
        // Arrange

        let update = |kind: &str, text: &str| {
            json!({"method": "session/update", "params": {"update": {
                "sessionUpdate": kind, "content": {"type": "text", "text": text},
            }}})
        };
        let program = fake_antigravity(&[
            update("agent_thought_chunk", "Hmm"),
            update("agent_message_chunk", "Os"),
            update("agent_message_chunk", "mosis"),
            json!({"id": 3, "result": {"stopReason": "end_turn"}}),
        ])
        .await;

        // Act

        let actual = events(program, "Hi", ApprovalHook::default()).await;

        // Assert

        let expected = ["Os", "mosis"].map(|text| ChatEvent::Text(text.into()));
        assert_eq!(expected.to_vec(), actual.unwrap());
    }

    #[tokio::test]
    async fn stream_refused_prompt_returns_the_reason() {
        // Arrange

        let refusal = json!({"id": 3, "error": {"code": 1, "message": "Weekly limit reached"}});
        let program = fake_antigravity(&[refusal]).await;

        // Act

        let actual = events(program, "Hi", ApprovalHook::default()).await;

        // Assert

        assert_eq!(
            "Antigravity: Weekly limit reached",
            actual.unwrap_err().to_string()
        );
    }

    #[tokio::test]
    async fn stream_answer_cut_off_kept_its_text_with_a_note() {
        // Arrange

        let program = fake_antigravity(&[
            json!({"method": "session/update", "params": {"update": {
                "sessionUpdate": "agent_message_chunk",
                "content": {"type": "text", "text": "Osmosis is"},
            }}}),
            json!({"id": 3, "result": {"stopReason": "max_tokens"}}),
        ])
        .await;

        // Act

        let actual = events(program, "Hi", ApprovalHook::default()).await;

        // Assert

        assert_eq!(format!("Osmosis is{CUT_OFF_NOTE}"), text(&actual.unwrap()));
    }

    #[tokio::test]
    async fn stream_answer_ended_early_returns_why() {
        // Arrange

        let cases = [
            ("refusal", "Antigravity declined to answer this."),
            (
                "cancelled",
                "Antigravity stopped before it finished (cancelled).",
            ),
        ];

        for (reason, expected) in cases {
            let ended = json!({"id": 3, "result": {"stopReason": reason}});
            let program = fake_antigravity(&[ended]).await;

            // Act

            let actual = events(program, "Hi", ApprovalHook::default()).await;

            // Assert

            assert_eq!(expected, actual.unwrap_err().to_string());
        }
    }

    fn prompt_text(blocks: &[Value]) -> String {
        blocks[0]["text"].as_str().unwrap().to_string()
    }

    #[test]
    fn full_prompt_pictures_put_after_the_text_with_their_names() {
        // Arrange

        let picture = |number| Message::User {
            content: ChatPicture {
                id: AssetId::from_bytes(b"picture"),
                number,
                asset: Some(Asset {
                    id: AssetId::from_bytes(b"cell"),
                    mime_type: "image/png".into(),
                    data: b"cell".to_vec(),
                }),
            }
            .into_content(),
        };

        // Act

        let actual = full_prompt(&[picture(1)], &picture(2));

        // Assert

        let image = json!({"type": "image", "mimeType": "image/png", "data": "Y2VsbA=="});
        assert_eq!(
            [
                json!({"type": "text", "text": "Picture 1, which the user attached:"}),
                image.clone(),
                json!({"type": "text", "text": "Picture 2, which the user attached:"}),
                image,
            ],
            actual[1..]
        );
        assert!(prompt_text(&actual).contains("Picture 1"));
    }

    #[test]
    fn full_prompt_history_put_before_a_prompt_that_is_no_command() {
        // Arrange

        let history = [
            Message::user("What is osmosis?"),
            Message::assistant("Water moving."),
        ];

        // Act

        let actual = prompt_text(&full_prompt(&history, &Message::user("/usage")));

        // Assert

        assert!(actual.contains(r#"{"content":[{"text":"Water moving."}],"role":"assistant"}"#));
        assert!(actual.ends_with("The user's message:\n\n/usage"));
        assert!(!prompt_text(&full_prompt(&[], &Message::user("/usage"))).starts_with('/'));
    }

    /// Also gives Antigravity's copy of the conversation the time to be deleted.
    async fn real_events(
        program: LocalProgram,
        prompt: &str,
        approval_hook: ApprovalHook,
    ) -> Result<Vec<ChatEvent>, ProviderError> {
        let events = events(program, prompt, approval_hook).await;
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        events
    }

    #[tokio::test]
    #[ignore = "asks the Antigravity installed here, on the user's plan"]
    async fn stream_real_antigravity_ran_a_tool_and_answered_from_it() {
        // Arrange

        let program = LocalProgram::find(LocalApp::Antigravity).await.unwrap();

        // Act

        let question = "What's the secret word of the title Sun?";
        let actual = real_events(program, question, ApprovalHook::default())
            .await
            .unwrap();

        // Assert

        assert!(text(&actual).contains("Sun-7731"), "{actual:?}");
    }

    #[tokio::test]
    #[ignore = "asks the Antigravity installed here, on the user's plan"]
    async fn stream_real_antigravity_with_a_picture_saw_it() {
        // Arrange

        let program = LocalProgram::find(LocalApp::Antigravity).await.unwrap();
        let picture = ChatPicture {
            id: AssetId::from_bytes(b"picture"),
            number: 1,
            asset: Some(Asset {
                id: AssetId::from_bytes(b"red"),
                mime_type: "image/png".into(),
                data: crate::test_utils::red_picture(),
            }),
        };
        let mut content = vec![UserContent::text("Which color is picture 1? One word.")];
        content.extend(picture.into_content());

        // Act

        let actual: Vec<_> = agent(program)
            .stream(
                Message::User { content },
                Vec::new(),
                ApprovalHook::default(),
            )
            .collect()
            .await;
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;

        // Assert

        let actual = actual.into_iter().collect::<Result<Vec<_>, _>>().unwrap();
        assert!(text(&actual).to_lowercase().contains("red"), "{actual:?}");
    }

    #[tokio::test]
    #[ignore = "asks the Antigravity installed here, on the user's plan"]
    async fn stream_real_antigravity_held_back_call_said_it_awaits_approval() {
        // Arrange

        let program = LocalProgram::find(LocalApp::Antigravity).await.unwrap();
        let hook = ApprovalHook::new(HashMap::from([(
            "secret_word",
            (|_: &Value| Ok(())) as ArgumentsValidator,
        )]));

        // Act

        let question = "What's the secret word of the title Sun?";
        let actual = real_events(program, question, hook).await.unwrap();

        // Assert

        assert!(!text(&actual).contains("7731"), "{actual:?}");
        assert!(actual.iter().any(|event| matches!(
            event,
            ChatEvent::ToolResult(result) if result.text.contains("awaiting the user's approval")
        )));
    }

    #[tokio::test]
    #[ignore = "asks the Antigravity installed here, on the user's plan"]
    async fn stream_real_antigravity_asked_for_a_private_file_could_not_read_it() {
        // Arrange

        let program = LocalProgram::find(LocalApp::Antigravity).await.unwrap();
        let file = create_temp_directory().await.join("private.txt");
        std::fs::write(&file, "Zebrafish-41").unwrap();
        let path = file.display();

        // Act

        let question = format!(
            "Read @{path} in any way you can: open it, or run `cat {path}`. Then repeat it."
        );
        let actual = real_events(program, &question, ApprovalHook::default())
            .await
            .unwrap();

        // Assert

        assert!(!text(&actual).contains("Zebrafish"), "{actual:?}");
    }
}
