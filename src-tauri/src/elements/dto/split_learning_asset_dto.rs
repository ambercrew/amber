use serde::Deserialize;
use uuid::Uuid;

use crate::elements::value_objects::learning_asset_part_settings::LearningAssetPartSettings;
use crate::elements::value_objects::reading_position::ReadingPosition;

/// Splits as previewed: the same `settings` and `joined` give the same parts, of which `parts` are made.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitLearningAssetRequestDto {
    pub learning_asset_id: Uuid,
    pub settings: LearningAssetPartSettings,
    /// Starts of the parts joined by hand with the one above.
    pub joined: Vec<ReadingPosition>,
    /// The parts to make, in reading order.
    pub parts: Vec<ChosenPartDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChosenPartDto {
    /// The id of the learning asset the part becomes.
    pub id: Uuid,
    /// The previewed part's start, which tells it from the others.
    pub start: ReadingPosition,
}
