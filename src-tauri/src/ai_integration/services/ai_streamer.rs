use std::sync::Arc;

use async_trait::async_trait;
use serde::Serialize;
use thiserror::Error;
use uuid::Uuid;

use crate::{
    ai_integration::{
        dto::stream_ai_request_dto::StreamAiRequestDto,
        entities::chat::Chat,
        entities::message::{ToolCallContent, ToolResultContent},
        services::agent_provider::AgentProviderError,
        services::ai_client_provider::AiClientProviderError,
        services::tool_approval_resolver::ToolApprovalResolverError,
    },
    common::repository_error::RepositoryError,
    database::transaction_manager::TransactionManagerError,
    elements::value_objects::element_id::ElementId,
};

#[derive(Clone, Serialize)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "event",
    content = "data"
)]
pub enum StreamLlmResponseEvent {
    CreatedChat(Chat),
    InProgress {
        chat_id: Uuid,
        text: String,
    },
    ToolCall {
        chat_id: Uuid,
        tool_call: Box<ToolCallContent>,
        /// Already persisted, so a call awaiting approval can be resolved mid-stream.
        message_id: Uuid,
        /// Where the call's change lands; never stored.
        #[serde(skip_serializing_if = "Option::is_none")]
        tool_location: Option<ElementId>,
        /// Written by the tool for a call awaiting approval; never stored.
        #[serde(skip_serializing_if = "Option::is_none")]
        approval_markdown: Option<String>,
    },
    ToolResult {
        chat_id: Uuid,
        tool_result: ToolResultContent,
    },
    /// The provider refused the chat's pictures, so it's being asked again without them.
    PicturesRefused {
        chat_id: Uuid,
    },
    Error(String),
}

#[derive(Error, Debug)]
pub enum OnEventCallbackError {
    #[error("An unknown error occurred: {0}")]
    Tauri(#[from] tauri::Error),
}

pub type OnEventCallback =
    Arc<dyn Send + Sync + Fn(StreamLlmResponseEvent) -> Result<(), OnEventCallbackError>>;

#[derive(Error, Debug)]
pub enum AiStreamerError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error(transparent)]
    AiClientProvider(#[from] AiClientProviderError),
    #[error(transparent)]
    OnEventCallback(#[from] OnEventCallbackError),
    #[error(transparent)]
    AgentProvider(#[from] AgentProviderError),
    #[error(transparent)]
    TransactionManager(#[from] TransactionManagerError),
    #[error(transparent)]
    ToolApprovalResolver(#[from] ToolApprovalResolverError),
}

#[async_trait]
pub trait AiStreamer: Send + Sync {
    async fn stream(
        &self,
        request: StreamAiRequestDto,
        on_event: OnEventCallback,
    ) -> Result<(), AiStreamerError>;
}
