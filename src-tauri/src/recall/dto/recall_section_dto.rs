use serde::Serialize;

use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::value_objects::recall_section::RecallSection;
use crate::recall::value_objects::section_key::SectionKey;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecallSectionResponseDto {
    pub key: SectionKey,
    pub heading: String,
    pub start: ReadingPosition,
    pub end: ReadingPosition,
}

impl From<RecallSection> for RecallSectionResponseDto {
    fn from(section: RecallSection) -> Self {
        RecallSectionResponseDto {
            key: section.key,
            heading: section.heading,
            start: section.start,
            end: section.end,
        }
    }
}
