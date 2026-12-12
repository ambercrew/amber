use async_trait::async_trait;
use serde_json::Value;
use thiserror::Error;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;

/// Writes a PDF learning asset's highlights, kept as the PDF view's own JSON list.
#[async_trait]
pub trait PdfHighlightsService: Send + Sync {
    /// Adds the regions an extract was captured from to its parent PDF's highlights.
    async fn add_capture_regions(
        &self,
        extract_parent: Option<ElementId>,
        regions: Vec<Value>,
    ) -> Result<(), PdfHighlightsError>;

    /// Saves the view's highlights; given the list it last loaded, applies only its own changes,
    /// keeping regions another request saved meanwhile (`DefaultPdfHighlightsService`'s `merge_pdf_highlights`).
    async fn save(
        &self,
        learning_asset_id: Uuid,
        highlights_json: String,
        previous_highlights_json: Option<String>,
    ) -> Result<(), PdfHighlightsError>;
}

#[derive(Debug, Error)]
pub enum PdfHighlightsError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),

    #[error("The PDF highlights aren't valid JSON")]
    InvalidJson(#[from] serde_json::Error),

    #[error("A PDF capture needs a learning asset parent.")]
    ParentNotLearningAsset,
}
