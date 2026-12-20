use crate::elements::value_objects::learning_asset_part::LearningAssetPart;
use crate::elements::value_objects::learning_asset_part_settings::LearningAssetPartSettings;

/// The parts a learning asset would be split into, and what it could be split at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningAssetPartsPreview {
    /// The heading levels in the text, highest first.
    pub heading_levels: Vec<u8>,
    pub has_horizontal_rules: bool,
    /// The settings used: those asked for, else the asset's defaults.
    pub settings: LearningAssetPartSettings,
    pub parts: Vec<LearningAssetPart>,
}
