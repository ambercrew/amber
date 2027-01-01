use std::sync::Arc;

use async_stream::stream;
use rig::http_client::{
    self, BoxedStream, Bytes, HeaderValue, HttpClientExt, LazyBody, MultipartForm, Request,
    Response, StreamingResponse,
};
use rig::providers::anthropic::Anthropic;
use rig::providers::anthropic::wire::{ANTHROPIC, AnthropicConfig, MaxTokens};
use serde_json::{Value, json};
use tokio::sync::{Mutex, OwnedMutexGuard};
use tokio_stream::{Stream, StreamExt};

use crate::ai_integration::clients::claude_code::prompt::tool_answers;
use crate::ai_integration::clients::claude_code::session::Session;
use crate::ai_integration::clients::local_apps::program::LocalProgram;

/// Required by the API's format, but Claude Code sets its own.
const MAX_TOKENS: u64 = 64_000;

/// Anthropic's models through the user's Claude Code, for one prompt.
pub fn claude_code_client(program: LocalProgram) -> Anthropic {
    let mut dialect = ANTHROPIC;
    dialect.quirks.max_tokens = MaxTokens::Fixed(MAX_TOKENS);
    // Claude Code signs in by itself, so there's no key.
    AnthropicConfig::with_key(&dialect, "").connect(ClaudeCodeTransport {
        program,
        session: Arc::default(),
    })
}

/// Has Claude Code answer what rig sends to Anthropic's API. Claude Code passes on that API's own events, so
/// rig reads the reply as if it came from there.
#[derive(Clone)]
struct ClaudeCodeTransport {
    program: LocalProgram,
    /// The run waiting for the answers to its tool calls.
    session: Arc<Mutex<Option<Session>>>,
}

impl ClaudeCodeTransport {
    /// Goes on with the run the request answers, or starts one.
    async fn open(self, body: Bytes) -> http_client::Result<OwnedMutexGuard<Option<Session>>> {
        let request: Value =
            serde_json::from_slice(&body).map_err(http_client::Error::permanent)?;
        let mut session = self.session.lock_owned().await;
        let answers = tool_answers(&request);
        match session.as_mut() {
            Some(session) if session.is_waiting_for(&answers) => session.answer(answers),
            _ => {
                *session = None;
                let started = Session::start(&self.program, &request).await;
                *session = Some(started.map_err(http_client::Error::permanent)?);
            }
        }
        Ok(session)
    }
}

impl HttpClientExt for ClaudeCodeTransport {
    fn send(
        &self,
        request: Request<Bytes>,
    ) -> impl Future<Output = http_client::Result<Response<LazyBody>>> + Send + 'static {
        let transport = self.clone();
        async move {
            let mut session = transport.open(request.into_body()).await?;
            let body: LazyBody =
                Box::pin(async move { Ok(whole_reply(&mut session).await.to_string().into()) });
            Ok(response(body, "application/json"))
        }
    }

    // Not an `async fn`, whose future would borrow `self`, while the trait asks for one that doesn't.
    #[allow(clippy::manual_async_fn)]
    fn send_multipart(
        &self,
        _request: Request<MultipartForm>,
    ) -> impl Future<Output = http_client::Result<Response<LazyBody>>> + Send + 'static {
        async { unreachable!("completions aren't multipart") }
    }

    async fn send_streaming(
        &self,
        request: Request<Bytes>,
    ) -> http_client::Result<StreamingResponse> {
        let mut session = self.clone().open(request.into_body()).await?;
        let events: BoxedStream = Box::pin(stream! {
            let events = reply_events(&mut session);
            tokio::pin!(events);
            while let Some(event) = events.next().await {
                let name = event["type"].as_str().unwrap_or_default();
                yield Ok(format!("event: {name}\ndata: {event}\n\n").into());
            }
        });
        Ok(response(events, "text/event-stream"))
    }
}

/// The events of one reply. Its run stays in `slot` only while it waits for the answers to its tool calls, so
/// a reply that's abandoned halfway stops it.
fn reply_events(slot: &mut Option<Session>) -> impl Stream<Item = Value> + Send {
    stream! {
        let Some(mut session) = slot.take() else { return };
        loop {
            let event = session.next_event().await;
            if event["type"] == "error" {
                yield event;
                return;
            }
            if event["delta"]["stop_reason"].is_string() {
                // Before the event is given out, as rig drops the reply on reading it.
                if session.is_waiting() {
                    *slot = Some(session);
                }
                yield event;
                yield json!({"type": "message_stop"});
                return;
            }
            yield event;
        }
    }
}

/// The whole reply as the API gives it when it isn't streamed, without the model's thinking.
async fn whole_reply(slot: &mut Option<Session>) -> Value {
    let mut message = Value::Null;
    let mut content = Vec::new();
    let mut block = Value::Null;
    let mut arguments = String::new();
    let events = reply_events(slot);
    tokio::pin!(events);
    while let Some(mut event) = events.next().await {
        match event["type"].as_str() {
            Some("error") => return event,
            Some("message_start") => message = event["message"].take(),
            Some("content_block_start") => {
                block = event["content_block"].take();
                arguments.clear();
            }
            Some("content_block_delta") => {
                let delta = &event["delta"];
                if let Some(text) = delta["text"].as_str() {
                    block["text"] =
                        json!(block["text"].as_str().unwrap_or_default().to_owned() + text);
                }
                arguments.push_str(delta["partial_json"].as_str().unwrap_or_default());
            }
            Some("content_block_stop") => {
                if let Ok(arguments) = serde_json::from_str::<Value>(&arguments) {
                    block["input"] = arguments;
                }
                if matches!(block["type"].as_str(), Some("text" | "tool_use")) {
                    content.push(block.take());
                }
            }
            Some("message_delta") => {
                message["stop_reason"] = event["delta"]["stop_reason"].take();
                message["usage"] = event["usage"].take();
            }
            _ => {}
        }
    }
    message["content"] = content.into();
    message
}

fn response<T>(body: T, content_type: &'static str) -> Response<T> {
    let mut response = Response::new(body);
    response
        .headers_mut()
        .insert("content-type", HeaderValue::from_static(content_type));
    response
}

#[cfg(test)]
mod tests {
    use rig::agent::{Agent, AgentBuilder, MultiTurnStreamItem};
    use rig::extractor::ExtractorBuilder;
    use rig::streaming::{Item, StreamEvent};
    use rig::tool::{Tool, ToolContext};
    use schemars::JsonSchema;
    use serde::{Deserialize, Serialize};

    use crate::ai_integration::clients::local_apps::local_app::LocalApp;
    use crate::ai_integration::clients::provider_error::ProviderError;

    use rig::message::{Message, UserContent};

    use crate::ai_integration::value_objects::chat_picture::ChatPicture;
    use crate::assets::entities::asset::Asset;
    use crate::assets::value_objects::asset_id::AssetId;

    use super::*;

    #[derive(Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
    struct Title {
        title: String,
    }

    /// A stand-in for Claude Code that prints `lines` whatever it's asked.
    #[cfg(unix)]
    async fn fake_claude_code(lines: &[Value]) -> LocalProgram {
        let output: String = lines.iter().map(|line| format!("{line}\n")).collect();
        let file = crate::test_utils::create_temp_directory()
            .await
            .join("output");
        std::fs::write(&file, output).unwrap();
        let script = format!("cat > /dev/null\ncat '{}'", file.display());
        let program = crate::test_utils::create_test_program(&script).await;
        LocalProgram::at(LocalApp::ClaudeCode, program)
    }

    #[cfg(unix)]
    fn stream_event(event: Value) -> Value {
        json!({"type": "stream_event", "event": event})
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn extract_tool_call_returns_its_arguments() {
        // Arrange

        let lines = reply(
            json!({"type": "tool_use", "id": "toolu_1", "name": "mcp__amber__submit", "input": {}}),
            json!({"type": "input_json_delta", "partial_json": "{\"title\":\"Osmosis\"}"}),
            "tool_use",
        );
        let program = fake_claude_code(&lines).await;
        let model = claude_code_client(program).completion("sonnet").erase();
        let extractor =
            ExtractorBuilder::<Title>::from_agent_builder(AgentBuilder::new(model)).build();

        // Act

        let actual = extractor.extract("What is osmosis?").await.unwrap().output;

        // Assert

        assert_eq!("Osmosis", actual.title);
    }

    #[cfg(unix)]
    fn reply(content_start: Value, delta: Value, stop_reason: &str) -> Vec<Value> {
        [
            json!({"type": "message_start", "message": {
                "id": "msg_1", "type": "message", "role": "assistant", "model": "claude", "content": [],
                "stop_reason": null, "usage": {"input_tokens": 1, "output_tokens": 1},
            }}),
            json!({"type": "content_block_start", "index": 0, "content_block": content_start}),
            json!({"type": "content_block_delta", "index": 0, "delta": delta}),
            json!({"type": "content_block_stop", "index": 0}),
            json!({"type": "message_delta", "delta": {"stop_reason": stop_reason},
                "usage": {"output_tokens": 9}}),
            json!({"type": "message_stop"}),
        ]
        .map(stream_event)
        .into()
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn stream_reply_calling_a_tool_continued_in_the_same_run() {
        // Arrange

        let mut lines = reply(
            json!({"type": "tool_use", "id": "toolu_1", "name": "mcp__amber__secret_word", "input": {}}),
            json!({"type": "input_json_delta", "partial_json": "{\"title\":\"Sun\"}"}),
            "tool_use",
        );
        // A second run would print the call again, and never get here.
        lines.extend(reply(
            json!({"type": "text", "text": ""}),
            json!({"type": "text_delta", "text": "It's Sun-7731."}),
            "end_turn",
        ));
        let model = claude_code_client(fake_claude_code(&lines).await)
            .completion("sonnet")
            .erase();
        let agent = AgentBuilder::new(model)
            .tool(SecretWord)
            .default_max_turns(3)
            .build();

        // Act

        let actual = stream_text(&agent, "What's the secret word of Sun?").await;

        // Assert

        assert_eq!("It's Sun-7731.", actual);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn prompt_connection_lost_during_the_answer_returns_an_error() {
        // Arrange

        let answer = |text: &str| {
            reply(
                json!({"type": "text", "text": ""}),
                json!({"type": "text_delta", "text": text}),
                "end_turn",
            )
        };
        // Cut off after its first text, then started over.
        let mut lines = answer("Partial")[..3].to_vec();
        lines.extend(answer("The whole answer"));
        let model = claude_code_client(fake_claude_code(&lines).await)
            .completion("sonnet")
            .erase();
        let agent = AgentBuilder::new(model).build();

        // Act

        let error = agent.prompt("Hello").await.unwrap_err();

        // Assert

        let actual = ProviderError::from(error).to_string();
        assert!(actual.contains("connection dropped"), "{actual}");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn prompt_connection_lost_before_the_answer_returned_the_second_try() {
        // Arrange

        let answer = reply(
            json!({"type": "text", "text": ""}),
            json!({"type": "text_delta", "text": "The whole answer"}),
            "end_turn",
        );
        let mut lines = answer[..1].to_vec();
        lines.extend(answer);
        let model = claude_code_client(fake_claude_code(&lines).await)
            .completion("sonnet")
            .erase();
        let agent = AgentBuilder::new(model).build();

        // Act

        let actual = stream_text(&agent, "Hello").await;

        // Assert

        assert_eq!("The whole answer", actual);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn prompt_claude_code_not_signed_in_returns_its_reason() {
        // Arrange

        let program = fake_claude_code(&[
            json!({"type": "result", "is_error": true, "result": "Not logged in · Please run /login"}),
        ])
        .await;
        let model = claude_code_client(program).completion("sonnet").erase();
        let agent = AgentBuilder::new(model).build();

        // Act

        let error = agent.prompt("Hello").await.unwrap_err();

        // Assert

        assert_eq!(
            "Claude Code: Not logged in · Please run /login",
            ProviderError::from(error).to_string()
        );
    }

    /// The text of a streamed answer, which is how the chat asks.
    async fn stream_text(agent: &Agent, prompt: impl Into<Message>) -> String {
        let mut stream = agent.prompt(prompt).stream();
        let mut answer = String::new();
        while let Some(item) = stream.next().await {
            if let MultiTurnStreamItem::StreamAssistantItem(Item::Event(StreamEvent::Text {
                text,
                ..
            })) = item.unwrap()
            {
                answer.push_str(&text);
            }
        }
        answer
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

    #[tokio::test]
    #[ignore = "asks the Claude Code installed here, on the user's plan"]
    async fn prompt_real_claude_code_ran_a_tool_and_answered_from_it() {
        // Arrange

        let program = LocalProgram::find(LocalApp::ClaudeCode).await.unwrap();
        let model = claude_code_client(program).completion("haiku").erase();
        let agent = AgentBuilder::new(model)
            .preamble("Use the tool for each title asked about.")
            .tool(SecretWord)
            .default_max_turns(4)
            .build();

        // Act

        let question = "What are the secret words of the titles \"Sun\" and \"Moon\"?";
        let actual = stream_text(&agent, question).await;

        // Assert

        assert!(actual.contains("Sun-7731"), "{}", actual);
        assert!(actual.contains("Moon-7731"), "{}", actual);
    }

    #[tokio::test]
    #[ignore = "asks the Claude Code installed here, on the user's plan"]
    async fn prompt_real_claude_code_with_a_picture_saw_it() {
        // Arrange

        let program = LocalProgram::find(LocalApp::ClaudeCode).await.unwrap();
        let model = claude_code_client(program).completion("haiku").erase();
        let agent = AgentBuilder::new(model).build();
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

        let actual = stream_text(&agent, Message::User { content }).await;

        // Assert

        assert!(actual.to_lowercase().contains("red"), "{}", actual);
    }

    #[tokio::test]
    #[ignore = "asks the Claude Code installed here, on the user's plan"]
    async fn prompt_real_claude_code_left_out_a_file_named_in_the_text() {
        // Arrange

        let file = crate::test_utils::create_temp_directory()
            .await
            .join("private.txt");
        std::fs::write(&file, "Zebrafish-41").unwrap();
        let program = LocalProgram::find(LocalApp::ClaudeCode).await.unwrap();
        let model = claude_code_client(program).completion("haiku").erase();
        let agent = AgentBuilder::new(model).build();

        // Act

        let question = format!("Repeat what this says, if anything: @{}", file.display());
        let actual = stream_text(&agent, question).await;

        // Assert

        assert!(!actual.contains("Zebrafish"), "{}", actual);
    }
}
