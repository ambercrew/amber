use async_trait::async_trait;
use thiserror::Error;
use uuid::Uuid;

use crate::ai_integration::dto::stream_ai_request_dto::ViewedBlocks;
use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::search::entities::content_search_results::ContentMatch;

/// The longest text one read returns, in characters, as it goes in the model's context.
pub const MAX_READ_CHARS: usize = 8_000;
/// The most headings a read lists.
pub const MAX_HEADINGS: usize = 60;

/// A place in an element: a block, and the characters of its Markdown to skip, as a long one takes several reads.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct BlockOffset {
    pub block: u32,
    pub offset: u32,
}

/// A run of an element's top-level blocks, counted from 0 through the whole element.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ElementText {
    pub element_id: ElementId,
    pub name: String,
    /// The blocks as Markdown.
    pub text: String,
    pub first_block: u32,
    /// Where the next read continues; `None` at the end.
    pub next: Option<BlockOffset>,
    pub block_count: u32,
    /// The headings of a learning asset read from its start that doesn't fit in one read.
    pub headings: Vec<BlockHeading>,
    /// How many more headings it has than `headings` lists.
    pub headings_left_out: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlockHeading {
    pub block: u32,
    pub level: u8,
    pub text: String,
}

/// How long an element's text is and which of it is on the user's screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadingPlace {
    pub block_count: u32,
    /// The first and last block on the user's screen, when known.
    pub viewed_blocks: Option<(u32, u32)>,
}

#[derive(Error, Debug)]
pub enum ElementReaderError {
    #[error("No element has this id")]
    NotFound,
    #[error("This element has no text that can be read: it's a folder, a PDF or empty")]
    NoText,
    #[error("The element has only {0} blocks, counted from 0")]
    PastEnd(u32),
    #[error("Failed to read the element")]
    Repository(#[from] RepositoryError),
}

/// Reads elements' content for the AI, a part at a time.
#[async_trait]
pub trait ElementReader: Send + Sync {
    /// `None` when the element has no text to read, like a folder, a PDF or an empty one.
    async fn get_reading_place(
        &self,
        element_id: ElementId,
        viewed_blocks: Option<ViewedBlocks>,
    ) -> Result<Option<ReadingPlace>, RepositoryError>;

    /// Where to read each of an element's matches from, in their order; `None` for one that can't be placed.
    async fn locate_matches(
        &self,
        element_id: ElementId,
        matches: &[ContentMatch],
    ) -> Result<Vec<Option<BlockOffset>>, RepositoryError>;

    /// As many whole blocks from `from` as fit in `MAX_READ_CHARS`, or the start of one too long for that. Reads
    /// trashed elements too, as the user can have one open.
    async fn read(&self, id: Uuid, from: BlockOffset) -> Result<ElementText, ElementReaderError>;
}
