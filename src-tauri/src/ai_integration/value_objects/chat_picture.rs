use base64::{Engine as _, engine::general_purpose::STANDARD};
use rig::message::{DocumentSourceKind, Image, ImageMediaType, MimeType, UserContent};

use crate::assets::entities::asset::Asset;
use crate::assets::value_objects::asset_id::AssetId;

/// A picture of a chat as the model is told about it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatPicture {
    pub id: AssetId,
    /// Its 1-based place among all of the chat's pictures, which the model names it by.
    pub number: usize,
    /// `None` when it's too old to send again, or hasn't synced to this device yet.
    pub asset: Option<Asset>,
}

impl ChatPicture {
    /// What it is, with the picture itself after it.
    pub fn into_content(self) -> Vec<UserContent> {
        let image = self.asset.and_then(image);
        let label = match image {
            Some(_) => format!("Picture {}, which the user attached:", self.number),
            None => format!(
                "[Picture {}, which the user attached, is left out here.]",
                self.number
            ),
        };
        std::iter::once(UserContent::text(label))
            .chain(image.map(UserContent::Image))
            .collect()
    }
}

fn image(asset: Asset) -> Option<Image> {
    Some(Image {
        media_type: Some(ImageMediaType::from_mime_type(&asset.mime_type)?),
        data: DocumentSourceKind::Base64(STANDARD.encode(asset.data)),
        ..Default::default()
    })
}
