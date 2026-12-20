use crate::elements::value_objects::reading_position::ReadingPosition;

/// A spot a learning asset can be split into parts at: its first block, a heading, or the block after
/// a horizontal rule.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningAssetPartStart {
    pub position: ReadingPosition,
    /// 1 for `h1` through 6 for `h6`; `None` when it doesn't start with a heading.
    pub heading_level: Option<u8>,
    pub after_horizontal_rule: bool,
    /// The heading's text, else the opening words; empty when there are none.
    pub title: String,
    /// Words up to the next start, headings' aside.
    pub word_count: u32,
}
