use rig::ErrorReport;
use rig::completion::{PromptError, StructuredOutputError};
use thiserror::Error;

use crate::SourceError;

/// OpenAI's code for a ChatGPT plan, or Amber's share of it, that's used up.
const PLAN_USED_UP: &str = "subscription_sharing_usage_limit_exceeded";

/// A failed call to the AI's provider, in the provider's own words, e.g. OpenAI's `error.message`.
#[derive(Error, Debug)]
pub enum ProviderError {
    #[error("HTTP {status}: {message}")]
    Http { status: u16, message: String },
    #[error(
        "You've reached a usage limit of your ChatGPT plan. See which one, or change Amber's, at https://chatgpt.com/settings/usage"
    )]
    PlanUsedUp,
    #[error("{0}")]
    Other(String),
}

impl ProviderError {
    /// Whether a request with pictures may have failed for having them. Providers word it their own way, so any
    /// refusal of the request itself counts.
    pub fn may_refuse_pictures(&self) -> bool {
        match self {
            Self::Http {
                status: 400 | 404 | 413 | 415 | 422,
                ..
            } => true,
            Self::Http {
                status: 401..=403 | 429,
                ..
            }
            | Self::PlanUsedUp => false,
            Self::Http { message, .. } | Self::Other(message) => {
                message.to_lowercase().contains("image")
            }
        }
    }
}

impl From<ErrorReport> for ProviderError {
    fn from(report: ErrorReport) -> Self {
        let body = report.provider_response.map(|response| response.body);
        if body
            .as_ref()
            .is_some_and(|body| body.contains(PLAN_USED_UP))
        {
            return Self::PlanUsedUp;
        }
        let message = body
            .as_ref()
            .and_then(|body| serde_json::from_str::<serde_json::Value>(body).ok())
            .and_then(|value| {
                let message = value["error"]["message"].as_str();
                message.or(value["detail"].as_str()).map(String::from)
            })
            .or_else(|| body.filter(|body| !body.is_empty()))
            .unwrap_or(report.message);
        match report.http_status {
            Some(status) if status >= 400 => Self::Http { status, message },
            _ => Self::Other(message),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn may_refuse_pictures_refused_or_unrelated_requests_told_apart() {
        // Arrange

        let errors = [
            (404, "No endpoints found that support image input"),
            (500, "missing data required for image input"),
            (500, "Internal error"),
            (401, "Invalid key"),
            (429, "Too many image tokens"),
        ]
        .map(|(status, message)| ProviderError::Http {
            status,
            message: message.into(),
        });

        // Act

        let actual = errors.map(|error| error.may_refuse_pictures());

        // Assert

        assert_eq!([true, true, false, false, false], actual);
    }
}
