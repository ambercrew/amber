use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::value_objects::section_id::SectionId;

/// Where one of a learning asset's sections starts, as placed; it ends where the next one starts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecallSectionStart {
    pub id: SectionId,
    pub position: ReadingPosition,
    /// The heading's text, or the opening words of a section that starts without one.
    pub heading: String,
}
