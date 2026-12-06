use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::value_objects::section_key::SectionKey;

/// A part of a learning asset the reader is asked to recall: from where it starts to where the next one does.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecallSection {
    pub key: SectionKey,
    /// The heading's text, or the opening words of a section that starts without one.
    pub heading: String,
    /// Where the section starts: its heading, if it has one.
    pub start: ReadingPosition,
    /// The section's last block, after which its checkpoint is shown.
    pub end: ReadingPosition,
}
