use crate::elements::value_objects::reading_position::ReadingPosition;

/// A top-level block of a learning asset's content with its plain text, found without mounting its split.
/// Used to find a learning asset's sections and quote them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningAssetBlock {
    pub position: ReadingPosition,
    /// Whether it's a horizontal rule, which has no text.
    pub is_horizontal_rule: bool,
    /// 1 for `h1` through 6 for `h6`; `None` for anything but a heading.
    pub heading_level: Option<u8>,
    pub text: String,
}
