use async_trait::async_trait;
use thiserror::Error;

#[cfg(not(test))]
use crate::ai_integration::clients::local_apps::error::LocalAppError;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::clients::multi_client::MultiClient;
#[cfg(not(test))]
use crate::ai_integration::services::chat_gpt_authenticator::ChatGptAuthenticatorError;
use crate::settings::value_objects::ai_provider::AiProvider;

#[derive(Error, Debug)]
pub enum AiClientProviderError {
    #[error("AI is not enabled in settings!")]
    AiNotEnabled,
    #[cfg(not(test))]
    #[error("{0} model name is not set in settings!")]
    ModelNameIsNotFilled(AiProvider),
    #[cfg(not(test))]
    #[error("{0} API key is not set in settings!")]
    ApiKeyNotSet(AiProvider),
    #[cfg(not(test))]
    #[error(transparent)]
    ChatGpt(#[from] ChatGptAuthenticatorError),
    #[cfg(not(test))]
    #[error(transparent)]
    LocalApp(#[from] LocalAppError),
    #[error("{0} only works for the chat. Pick another AI provider in Settings to use this.")]
    ChatOnly(AiProvider),
}

/// What the chat runs on.
pub enum ChatClient {
    Model(Box<MultiClient>),
    /// Runs the chat itself, so it can't stand in for a model elsewhere.
    #[cfg_attr(test, allow(dead_code))]
    Antigravity(LocalProgram),
}

#[async_trait]
pub trait AiClientProvider: Send + Sync {
    /// A model to ask, for anything but the chat. `ChatOnly` when the provider has none.
    async fn get_client(&self) -> Result<MultiClient, AiClientProviderError>;
    async fn get_chat_client(&self) -> Result<ChatClient, AiClientProviderError>;
    async fn get_completion_model_name(&self) -> Result<String, AiClientProviderError>;
}
