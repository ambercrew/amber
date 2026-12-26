use async_trait::async_trait;
use thiserror::Error;

use crate::ai_integration::clients::multi_client::multiclient::MultiClient;
use crate::ai_integration::clients::provider_error::ExtractionError;
use crate::ai_integration::dto::recall_coach_dto::RecallFeedbackRequestDto;
use crate::ai_integration::services::ai_client_provider::AiClientProviderError;
use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;

#[derive(Error, Debug)]
pub enum RecallCoachError {
    #[error(transparent)]
    AiClientProvider(#[from] AiClientProviderError),
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error(transparent)]
    Extraction(#[from] ExtractionError),
    #[error("The section has no text saved yet")]
    EmptySection,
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
