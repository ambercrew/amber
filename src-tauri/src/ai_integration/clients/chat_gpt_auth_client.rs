use async_trait::async_trait;
#[cfg(test)]
use mockall::automock;
use thiserror::Error;

use crate::ai_integration::value_objects::ai_model::AiModel;
use crate::ai_integration::value_objects::chat_gpt_tokens::ChatGptTokens;

#[derive(Error, Debug)]
pub enum ChatGptAuthClientError {
    /// OpenAI no longer accepts the refresh token, e.g. after disconnecting Amber in ChatGPT's settings.
    #[error("Your ChatGPT sign-in has ended. Sign in again in Settings.")]
    SignInEnded,
    /// OpenAI doesn't say why, but does so for a plan that other apps can't use, like the free one.
    #[error(
        "ChatGPT didn't accept this sign-in. Using it in other apps usually needs a paid plan, so a free account may not work."
    )]
    CodeRefused,
    #[error("Couldn't reach OpenAI: {0}")]
    Unreachable(String),
    #[error("OpenAI refused the request: {0}")]
    Refused(String),
}

/// An authorization code and what it was asked for with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthorizationCode {
    pub client_id: String,
    pub code: String,
    pub code_verifier: String,
    pub redirect_uri: String,
}

pub struct SignInGrant {
    pub tokens: ChatGptTokens,
    pub id_token: String,
    pub scopes: Vec<String>,
}

/// OpenAI's side of "Sign in with ChatGPT" for open-source apps:
/// https://developers.openai.com/siwc/token-sharing-open-source
#[cfg_attr(test, automock)]
#[async_trait]
pub trait ChatGptAuthClient: Send + Sync {
    async fn exchange_code(
        &self,
        code: AuthorizationCode,
    ) -> Result<SignInGrant, ChatGptAuthClientError>;

    async fn renew(
        &self,
        client_id: &str,
        refresh_token: &str,
    ) -> Result<ChatGptTokens, ChatGptAuthClientError>;

    async fn revoke(
        &self,
        client_id: &str,
        refresh_token: &str,
    ) -> Result<(), ChatGptAuthClientError>;

    /// The models offered to the account, in OpenAI's order.
    async fn list_models(&self, access_token: &str)
    -> Result<Vec<AiModel>, ChatGptAuthClientError>;
}
