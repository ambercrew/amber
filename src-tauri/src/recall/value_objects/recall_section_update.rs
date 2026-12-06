use uuid::Uuid;

use crate::recall::entities::recall_section_start::RecallSectionStart;
use crate::recall::value_objects::recall_section_settings::RecallSectionSettings;
use crate::recall::value_objects::stale_split::StaleSplit;

/// Where a learning asset's sections start now, worked out from what was saved when it was read, so
/// it's saved only if that is still what's saved.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecallSectionUpdate {
    pub learning_asset_id: Uuid,
    pub settings: RecallSectionSettings,
    pub placed_with: Option<RecallSectionSettings>,
    pub old: Vec<RecallSectionStart>,
    /// The edited splits it took in, cleared once it's saved unless edited again meanwhile.
    pub stale: Vec<StaleSplit>,
    pub new: Vec<RecallSectionStart>,
}
