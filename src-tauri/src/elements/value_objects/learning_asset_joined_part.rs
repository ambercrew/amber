use crate::elements::value_objects::reading_position::ReadingPosition;

/// A part joined into another, shown under it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningAssetJoinedPart {
    pub title: String,
    pub word_count: u32,
    pub start: ReadingPosition,
    /// Joined by the reader, who can undo it, rather than for being short.
    pub by_hand: bool,
    /// What had been joined into it before.
    pub joined: Vec<LearningAssetJoinedPart>,
}
