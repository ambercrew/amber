use std::collections::HashMap;

use uuid::Uuid;

use crate::assets::value_objects::asset_id::AssetId;

/// A picture the user sent with a message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MessagePicture {
    pub id: Uuid,
    pub message_id: Uuid,
    pub asset_id: AssetId,
    pub position: i64,
}

impl MessagePicture {
    /// The pictures of one message, in the order given.
    pub fn of_message(message_id: Uuid, asset_ids: Vec<AssetId>) -> Vec<Self> {
        (0..)
            .zip(asset_ids)
            .map(|(position, asset_id)| Self {
                id: Uuid::new_v4(),
                message_id,
                asset_id,
                position,
            })
            .collect()
    }
}

/// Groups pictures by their message, keeping their order.
pub fn group_pictures_by_message(pictures: Vec<MessagePicture>) -> HashMap<Uuid, Vec<AssetId>> {
    let mut grouped: HashMap<Uuid, Vec<AssetId>> = HashMap::new();
    for picture in pictures {
        grouped
            .entry(picture.message_id)
            .or_default()
            .push(picture.asset_id);
    }
    grouped
}
