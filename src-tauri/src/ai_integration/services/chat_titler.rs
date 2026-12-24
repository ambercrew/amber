use async_trait::async_trait;
use thiserror::Error;
use uuid::Uuid;

use crate::ai_integration::clients::multi_client::multiclient::MultiClient;
use crate::ai_integration::clients::provider_error::ExtractionError;
use crate::ai_integration::services::ai_client_provider::AiClientProviderError;
use crate::common::repository_error::RepositoryError;

#[derive(Error, Debug)]
pub enum ChatTitlerError {
    #[error(transparent)]
    AiClientProvider(#[from] AiClientProviderError),
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error(transparent)]
    Extraction(#[from] ExtractionError),
}

/// Names a chat after its first message, in place of the title `Chat::from_prompt` gave it.
#[async_trait]
pub trait ChatTitler: Send + Sync {
    /// Reads what naming needs, so the scope can close before `ChatTitleJob::run` asks the model.
    /// `None` when the chat already has a title of its own, or is past its first message.
    async fn prepare_title(&self, chat_id: Uuid) -> Result<Option<ChatTitleJob>, ChatTitlerError>;

    /// Saves the title, returning whether it did: not when the user renamed the chat meanwhile.
    async fn save_title(&self, job: &ChatTitleJob, title: &str) -> Result<bool, ChatTitlerError>;
}

/// A chat ready to be named, holding no database access.
pub struct ChatTitleJob {
    pub(in crate::ai_integration) chat_id: Uuid,
    pub(in crate::ai_integration) client: MultiClient,
    pub(in crate::ai_integration) model: String,
    pub(in crate::ai_integration) prompt: String,
}
