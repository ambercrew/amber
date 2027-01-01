use uuid::fmt::Hyphenated;

use crate::ai_integration::entities::message_picture::MessagePicture;
use crate::assets::value_objects::asset_id::{AssetId, InvalidAssetId};

pub struct MessagePictureRow {
    pub id: Hyphenated,
    pub ai_message_id: Hyphenated,
    pub asset_id: String,
    pub position: i64,
}

impl TryFrom<MessagePictureRow> for MessagePicture {
    type Error = InvalidAssetId;

    fn try_from(value: MessagePictureRow) -> Result<Self, Self::Error> {
        Ok(Self {
            id: value.id.into_uuid(),
            message_id: value.ai_message_id.into_uuid(),
            asset_id: AssetId::try_from(value.asset_id)?,
            position: value.position,
        })
    }
}
