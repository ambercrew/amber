use serde::{Deserialize, Serialize};

/// Which of a learning asset's part starts to split it at.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningAssetPartSettings {
    /// Splits at headings of this level and above; `None` at none.
    pub heading_level: Option<u8>,
    pub at_horizontal_rules: bool,
    /// A part with fewer words is joined with the next one.
    pub min_words: u32,
}
