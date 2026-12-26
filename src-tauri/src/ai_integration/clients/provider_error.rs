use rig::ErrorReport;
use rig::completion::{PromptError, StructuredOutputError};
use thiserror::Error;

use crate::SourceError;

/// A failed call to the AI's provider, in the provider's own words, e.g. OpenAI's `error.message`.
#[derive(Error, Debug)]
pub enum ProviderError {
    #[error("HTTP {status}: {message}")]
    Http { status: u16, message: String },
    #[error("{0}")]
    Other(String),
}

impl From<ErrorReport> for ProviderError {
    fn from(report: ErrorReport) -> Self {
        let body = report.provider_response.map(|response| response.body);
        let message = body
            .as_ref()
            .and_then(|body| serde_json::from_str::<serde_json::Value>(body).ok())
            .and_then(|value| value["error"]["message"].as_str().map(String::from))
            .or_else(|| body.filter(|body| !body.is_empty()))
            .unwrap_or(report.message);
        match report.http_status {
            Some(status) => Self::Http { status, message },
            None => Self::Other(message),
        }
    }
}

impl From<PromptError> for ProviderError {
    fn from(error: PromptError) -> Self {
        match error {
            PromptError::Provider(error) => error.report().into(),
            PromptError::Report(report) => report.into(),
            other => Self::Other(other.to_string()),
        }
    }
}

/// A failed `MultiClient::extract`.
#[derive(Error, Debug)]
pub enum ExtractionError {
    #[error(transparent)]
    Provider(#[from] ProviderError),
    #[error("The AI's answer couldn't be read: {0}")]
    Unreadable(#[source] SourceError),
}

impl From<StructuredOutputError> for ExtractionError {
    fn from(error: StructuredOutputError) -> Self {
        match error {
            StructuredOutputError::Prompt(
                error @ (PromptError::Provider(_) | PromptError::Report(_)),
            ) => Self::Provider(error.into()),
            other => Self::Unreadable(Box::new(other)),
        }
    }
}
