/// The profile's recall settings a learning asset's sections were placed with.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RecallSectionSettings {
    pub heading_level: u8,
    pub min_words: u32,
}
