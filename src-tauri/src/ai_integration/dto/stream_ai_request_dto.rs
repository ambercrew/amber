use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::assets::value_objects::asset_id::AssetId;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::reading_position::ReadingPosition;

/// The first and last block of a learning asset on the user's screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewedBlocks {
    pub first: ReadingPosition,
    pub last: ReadingPosition,
}

#[derive(Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamAiRequestDto {
    pub prompt: String,
    pub chat_id: Option<Uuid>,
    /// The element that is used as the basis for AI generation, often
    /// the element that the user is currently viewing.
    pub element_id: Option<ElementId>,
    /// Text snippets added as extra context. Never used for
    /// chat-title generation.
    pub context_snippets: Vec<String>,
    /// Pictures sent with the prompt, prepared by `attach_ai_picture`.
    #[serde(default)]
    pub pictures: Vec<AssetId>,
    /// What's on screen of the element as the prompt is sent, when it's an open learning asset.
    #[serde(default)]
    pub viewed_blocks: Option<ViewedBlocks>,
}
