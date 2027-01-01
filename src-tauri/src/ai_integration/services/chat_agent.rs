use std::pin::Pin;
use std::sync::Arc;

use async_stream::stream;
use rig::{
    agent::{Agent, MultiTurnStreamItem},
    completion::PromptError,
    message::Message,
    streaming::{Item, StreamEvent},
};
use tokio_stream::{Stream, StreamExt};

use crate::ai_integration::ai_state::AiState;
use crate::ai_integration::approval_hook::ApprovalHook;
use crate::ai_integration::clients::antigravity::agent::AntigravityAgent;
use crate::ai_integration::clients::provider_error::ProviderError;
use crate::ai_integration::state_cancellation_hook::StateCancellationHook;
use crate::ai_integration::value_objects::chat_event::ChatEvent;

pub type ChatEvents = Pin<Box<dyn Stream<Item = Result<ChatEvent, ProviderError>> + Send>>;

/// What answers in the chat.
pub enum ChatAgent {
    /// A model whose tool calls rig runs.
    Rig(Agent),
    /// An app that runs the whole turn itself.
    Antigravity(AntigravityAgent),
}

impl ChatAgent {
    /// Answers `prompt`. A cancelled answer just ends.
    pub fn stream(
        self,
        prompt: Message,
        history: Vec<Message>,
        state: Arc<AiState>,
        approval_hook: ApprovalHook,
    ) -> ChatEvents {
        match self {
            Self::Rig(agent) => Box::pin(stream_rig(agent, prompt, history, state, approval_hook)),
            Self::Antigravity(agent) => Box::pin(agent.stream(prompt, history, approval_hook)),
        }
    }

    #[cfg(test)]
    pub fn rig(&self) -> &Agent {
        match self {
            Self::Rig(agent) => agent,
            Self::Antigravity(_) => panic!("run by Antigravity"),
        }
    }
}

fn stream_rig(
    agent: Agent,
    prompt: Message,
    history: Vec<Message>,
    state: Arc<AiState>,
    approval_hook: ApprovalHook,
) -> impl Stream<Item = Result<ChatEvent, ProviderError>> + Send {
    stream! {
        let mut items = agent
            .prompt(prompt)
            .history(history)
            .add_hook(StateCancellationHook::new(state))
            .add_hook(approval_hook)
            .stream();
        while let Some(item) = items.next().await {
            match item {
                Ok(MultiTurnStreamItem::StreamAssistantItem(Item::Event(StreamEvent::Text {
                    text,
                    ..
                }))) => yield Ok(ChatEvent::Text(text)),
                Ok(MultiTurnStreamItem::ToolCall { tool_call }) => {
                    // rig mints an id for providers that send none (e.g. Ollama).
                    yield Ok(ChatEvent::ToolCall(tool_call.into()));
                }
                Ok(MultiTurnStreamItem::ToolResult { tool_result }) => {
                    yield Ok(ChatEvent::ToolResult(tool_result.into()));
                }
                Ok(_) => {}
                Err(PromptError::Cancelled { .. }) => return,
                Err(error) => {
                    log::error!("Error happened while streaming {error:?}");
                    yield Err(ProviderError::from(error));
                    return;
                }
            }
        }
    }
}
