use async_trait::async_trait;
use thiserror::Error;
use uuid::Uuid;

use crate::ai_integration::dto::resolve_tool_approval_request_dto::ApprovalDecision;
use crate::ai_integration::entities::message::{Message, ToolCallContent};
use crate::ai_integration::services::tools_provider::ToolsProviderError;
use crate::ai_integration::tools::app_tools::ToolCallDescription;
use crate::common::repository_error::RepositoryError;

#[derive(Error, Debug)]
pub enum ToolApprovalResolverError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error("This message isn't awaiting approval")]
    NotAwaitingApproval,
    #[error("This was already approved or rejected")]
    AlreadyResolved,
    #[error(transparent)]
    Tools(#[from] ToolsProviderError),
    #[error("{0}")]
    InvalidArguments(String),
    #[error("{0}")]
    ToolFailed(String),
}

#[async_trait]
pub trait ToolApprovalResolver: Send + Sync {
    /// Records the user's decision on a tool call awaiting approval, running the tool if approved, with
    /// the arguments as they edited them.
    async fn resolve(
        &self,
        message_id: Uuid,
        decision: ApprovalDecision,
    ) -> Result<Message, ToolApprovalResolverError>;

    /// How a call is shown, written by its tool each time; only calls with a saved context have one.
    async fn describe(
        &self,
        tool_call: &ToolCallContent,
    ) -> Result<ToolCallDescription, ToolApprovalResolverError>;

    /// `describe` for each message of a chat, the default for those that aren't calls. Calls made in the
    /// same context share its tools, as building them reads the open element.
    async fn describe_all(
        &self,
        messages: &[Message],
    ) -> Result<Vec<ToolCallDescription>, ToolApprovalResolverError>;
}
