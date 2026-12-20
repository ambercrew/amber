use serde::Deserialize;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindLearningAssetAnchorRequestDto {
    pub learning_asset_id: Uuid,
    /// An in-document link's target, its `#` fragment without the `#`.
    pub anchor: String,
}
