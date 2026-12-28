use async_trait::async_trait;
use thiserror::Error;

use crate::SourceError;
use crate::ai_integration::clients::chat_gpt_auth_client::ChatGptAuthClientError;
use crate::ai_integration::value_objects::ai_model::AiModel;
use crate::common::utils::oauth_redirect::OAuthRedirectError;
use crate::secrets::repositories::secrets_repository::SecretsRepositoryError;
use crate::settings::repositories::settings_repository::SettingsRepositoryError;

/// Opens a URL in the system's browser.
pub type OpenBrowser<'a> = &'a (dyn Fn(String) -> Result<(), SourceError> + Send + Sync);

#[derive(Error, Debug)]
pub enum ChatGptAuthenticatorError {
    #[error("You're signed out of ChatGPT. Sign in again in Settings.")]
    NotSignedIn,
    #[error("Couldn't start the local sign-in server")]
    CannotListen(#[source] std::io::Error),
    #[error("Couldn't open the browser")]
    CannotOpenBrowser(#[source] SourceError),
    #[error("The ChatGPT sign-in was cancelled")]
    Denied,
    #[error("ChatGPT couldn't sign you in: {0}")]
    Failed(String),
    #[error("ChatGPT sent back an invalid sign-in: {0}")]
    InvalidSignIn(&'static str),
    #[error(
        "You signed in without letting Amber use your ChatGPT plan. Sign in again and allow it."
    )]
    PlanDeclined,
    #[error(
        "You're signed out here, but ChatGPT couldn't confirm it. You can disconnect Amber in ChatGPT's settings."
    )]
    SignOutUnconfirmed(#[source] ChatGptAuthClientError),
    #[error(transparent)]
    Redirect(#[from] OAuthRedirectError),
    #[error(transparent)]
    Client(#[from] ChatGptAuthClientError),
    #[error(transparent)]
    Secrets(#[from] SecretsRepositoryError),
    #[error(transparent)]
    Settings(#[from] SettingsRepositoryError),
}

/// "Sign in with ChatGPT", which lets Amber use the user's own ChatGPT plan.
#[async_trait]
pub trait ChatGptAuthenticator: Send + Sync {
    /// Signs in through the browser, to the last account if its sign-in ended, and picks a model if the one
    /// in settings isn't offered to it.
    async fn sign_in(&self, open_browser: OpenBrowser<'_>)
    -> Result<(), ChatGptAuthenticatorError>;

    /// Also forgets the account, so the next sign-in can be to another one.
    async fn sign_out(&self) -> Result<(), ChatGptAuthenticatorError>;

    /// A token that's valid for the next minutes, renewed if needed.
    async fn access_token(&self) -> Result<String, ChatGptAuthenticatorError>;

    async fn list_models(&self) -> Result<Vec<AiModel>, ChatGptAuthenticatorError>;
}
