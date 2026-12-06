use crate::recall::value_objects::section_id::SectionId;

/// Identifies an attempt: its section, and its place among that section's attempts.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct RecallAttemptId {
    pub section_id: SectionId,
    /// From 0 for the first attempt.
    pub number: u32,
}
