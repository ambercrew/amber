use std::path::PathBuf;

use async_trait::async_trait;
use serde::Serialize;
use thiserror::Error;
use uuid::Uuid;

use crate::{SourceError, common::repository_error::RepositoryError};

#[derive(Error, Debug)]
pub enum DocumentUploaderError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error("An unknown error occurred")]
    Unknown(#[source] SourceError),
    #[error("Failed to read the file")]
    Read(#[from] std::io::Error),
    #[error("The file isn't a readable PDF: it may be damaged or protected by a password")]
    UnreadablePdf,
    #[error("The file isn't UTF-8 text")]
    NotUtf8(#[from] std::string::FromUtf8Error),
    #[error("No text was found in the file. If it's a scan, it needs text recognition (OCR) first")]
    NoText,
}

impl From<String> for DocumentUploaderError {
    fn from(value: String) -> Self {
        #[derive(Debug)]
        struct StringError(String);
        impl std::fmt::Display for StringError {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                write!(f, "{}", self.0)
            }
        }
        impl std::error::Error for StringError {}
        DocumentUploaderError::Unknown(Box::new(StringError(value)))
    }
}

/// Whether the document was stored, or the upload was stopped before anything was.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UploadOutcome {
    Uploaded,
    Stopped,
}

#[async_trait]
pub trait DocumentUploader: Send + Sync {
    async fn upload_document(
        &self,
        path: PathBuf,
        chat_id: Uuid,
    ) -> Result<UploadOutcome, DocumentUploaderError>;
}
