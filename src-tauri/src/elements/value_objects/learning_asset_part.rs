use crate::elements::value_objects::learning_asset_joined_part::LearningAssetJoinedPart;
use crate::elements::value_objects::reading_position::ReadingPosition;

/// A range of a learning asset's text to make a learning asset of its own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningAssetPart {
    pub title: String,
    pub word_count: u32,
    pub start: ReadingPosition,
    /// Where the next part starts; `None` for the last one.
    pub end: Option<ReadingPosition>,
    /// The parts joined into it, in reading order, aside from the one it's named after.
    pub joined: Vec<LearningAssetJoinedPart>,
}
