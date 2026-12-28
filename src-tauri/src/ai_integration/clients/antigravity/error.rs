use std::io;

use thiserror::Error;

use crate::ai_integration::clients::provider_error::ProviderError;

#[derive(Error, Debug)]
pub enum AntigravityError {
    #[error("Couldn't run Antigravity: {0}")]
    CannotRun(#[from] io::Error),
    #[error("Antigravity isn't signed in. Run agy in a terminal and sign in there.")]
    NotSignedIn,
    #[error("Antigravity didn't start in time.")]
    NoAnswer,
    #[error("Antigravity stopped without an answer.")]
    Stopped,
    #[error("Antigravity declined to answer this.")]
    Declined,
    #[error("Antigravity stopped before it finished ({0}).")]
    Unfinished(String),
    #[error("Antigravity: {0}")]
    Refused(String),
}

impl From<AntigravityError> for ProviderError {
    fn from(error: AntigravityError) -> Self {
        Self::Other(error.to_string())
    }
}
