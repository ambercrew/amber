use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::elements::value_objects::learning_asset_joined_part::LearningAssetJoinedPart;
use crate::elements::value_objects::learning_asset_part::LearningAssetPart;
use crate::elements::value_objects::learning_asset_part_settings::LearningAssetPartSettings;
use crate::elements::value_objects::learning_asset_parts_preview::LearningAssetPartsPreview;
use crate::elements::value_objects::reading_position::ReadingPosition;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningAssetPartsPreviewRequestDto {
    pub learning_asset_id: Uuid,
    /// `None` uses the defaults for this asset.
    pub settings: Option<LearningAssetPartSettings>,
    /// Starts of the parts joined by hand with the one above.
    pub joined: Vec<ReadingPosition>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningAssetPartsPreviewResponseDto {
    pub heading_levels: Vec<u8>,
    pub has_horizontal_rules: bool,
    pub settings: LearningAssetPartSettings,
    pub parts: Vec<LearningAssetPartResponseDto>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningAssetPartResponseDto {
    pub title: String,
    pub word_count: u32,
    pub start: ReadingPosition,
    pub joined: Vec<LearningAssetJoinedPartResponseDto>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningAssetJoinedPartResponseDto {
    pub title: String,
    pub word_count: u32,
    pub start: ReadingPosition,
    pub by_hand: bool,
    pub joined: Vec<LearningAssetJoinedPartResponseDto>,
}

impl From<LearningAssetPartsPreview> for LearningAssetPartsPreviewResponseDto {
    fn from(preview: LearningAssetPartsPreview) -> Self {
        LearningAssetPartsPreviewResponseDto {
            heading_levels: preview.heading_levels,
            has_horizontal_rules: preview.has_horizontal_rules,
            settings: preview.settings,
            parts: preview
                .parts
                .into_iter()
                .map(LearningAssetPartResponseDto::from)
                .collect(),
        }
    }
}

impl From<LearningAssetPart> for LearningAssetPartResponseDto {
    fn from(part: LearningAssetPart) -> Self {
        LearningAssetPartResponseDto {
            title: part.title,
            word_count: part.word_count,
            start: part.start,
            joined: part
                .joined
                .into_iter()
                .map(LearningAssetJoinedPartResponseDto::from)
                .collect(),
        }
    }
}

impl From<LearningAssetJoinedPart> for LearningAssetJoinedPartResponseDto {
    fn from(part: LearningAssetJoinedPart) -> Self {
        LearningAssetJoinedPartResponseDto {
            title: part.title,
            word_count: part.word_count,
            start: part.start,
            by_hand: part.by_hand,
            joined: part.joined.into_iter().map(Self::from).collect(),
        }
    }
}
