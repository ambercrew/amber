use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachAiPictureRequestDto {
    /// A `data:image/` URI, or the `src` of a stored asset.
    pub src: String,
}
