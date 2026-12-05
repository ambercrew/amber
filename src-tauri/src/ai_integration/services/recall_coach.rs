use async_trait::async_trait;
use rig::ErrorReport;
use thiserror::Error;

use crate::SourceError;
use crate::ai_integration::clients::multi_client::multiclient::MultiClient;
use crate::ai_integration::dto::recall_coach_dto::RecallFeedbackRequestDto;
use crate::ai_integration::services::ai_client_provider::AiClientProviderError;
use crate::ai_integration::services::ai_streamer::provider_failure;
use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;

#[derive(Error, Debug)]
pub enum RecallCoachError {
    #[error(transparent)]
    AiClientProvider(#[from] AiClientProviderError),
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error("HTTP {status}: {message}")]
    ProviderHttpError { status: u16, message: String },
    #[error("{0}")]
    ProviderError(String),
    #[error("The AI's answer couldn't be read: {0}")]
    Extraction(#[source] SourceError),
    #[error("The section has no text saved yet")]
    EmptySection,
}

impl From<ErrorReport> for RecallCoachError {
    fn from(report: ErrorReport) -> Self {
        match provider_failure(&report) {
            (Some(status), message) => RecallCoachError::ProviderHttpError { status, message },
            (None, message) => RecallCoachError::ProviderError(message),
        }
    }
}

/// The AI behind recall checkpoints: it checks a recall against its section in one structured call.
#[async_trait]
pub trait RecallCoach: Send + Sync {
    /// Reads all checking needs (the section's text, the AI client), so the scope can close before
    /// the slow call to the model, which `RecallFeedbackJob::run` makes.
    async fn prepare_feedback(
        &self,
        request: RecallFeedbackRequestDto,
    ) -> Result<RecallFeedbackJob, RecallCoachError>;
}

/// A recall ready to check, holding no database access: the prompt, the model to ask and the
/// section's blocks its quotes are located in.
pub struct RecallFeedbackJob {
    pub(in crate::ai_integration) client: MultiClient,
    pub(in crate::ai_integration) model: String,
    pub(in crate::ai_integration) prompt: String,
    pub(in crate::ai_integration) blocks: Vec<LearningAssetBlock>,
}
