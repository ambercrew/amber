//! Which of a chat's pictures the model is sent, and with which message.

use std::collections::HashMap;

use uuid::Uuid;

use rig::message::{Message as RigMessage, UserContent};

use crate::ai_integration::entities::message_picture::MessagePicture;
use crate::ai_integration::value_objects::chat_picture::ChatPicture;
use crate::assets::repositories::asset_repository::AssetRepository;
use crate::common::repository_error::RepositoryError;

/// How many of the newest are sent again with each message; the model is only told of the older ones. `fit_picture`
/// keeps each small enough for all of them to fit in a request.
pub const MAX_SENT_PICTURES: usize = 10;

/// The chat's `pictures`, in the order they came, by the message each was sent with.
pub async fn pictures_by_message(
    asset_repository: &dyn AssetRepository,
    pictures: Vec<MessagePicture>,
) -> Result<HashMap<Uuid, Vec<ChatPicture>>, RepositoryError> {
    let first_sent = pictures.len().saturating_sub(MAX_SENT_PICTURES);
    let mut by_message: HashMap<Uuid, Vec<ChatPicture>> = HashMap::new();
    for (index, picture) in pictures.into_iter().enumerate() {
        let asset = if index >= first_sent {
            asset_repository.get(&picture.asset_id).await?
        } else {
            None
        };
        by_message
            .entry(picture.message_id)
            .or_default()
            .push(ChatPicture {
                id: picture.asset_id,
                number: index + 1,
                asset,
            });
    }
    Ok(by_message)
}

/// `message` for a model that refuses pictures, told of each one it has. `None` when it has none.
pub fn without_pictures(message: &RigMessage) -> Option<RigMessage> {
    message.images().next()?;
    let RigMessage::User { content } = message else {
        return None;
    };
    let mut kept: Vec<UserContent> = Vec::with_capacity(content.len());
    for part in content {
        match (part, kept.last_mut()) {
            // The text before a picture names it.
            (UserContent::Image(_), Some(UserContent::Text(label))) => {
                let name = label.text.trim_end_matches(':');
                label.text =
                    format!("[{name}, is left out, as this model can't be sent pictures.]");
            }
            (UserContent::Image(_), _) => {}
            (part, _) => kept.push(part.clone()),
        }
    }
    Some(RigMessage::User { content: kept })
}

#[cfg(test)]
mod tests {
    use crate::assets::entities::asset::Asset;
    use crate::assets::value_objects::asset_id::AssetId;
    use crate::test_utils::create_test_injector;

    use super::*;

    #[tokio::test]
    async fn pictures_by_message_more_than_are_sent_left_out_the_oldest() {
        // Arrange

        let injector = create_test_injector().await;
        let scope = injector.start_scope();
        let assets = scope.resolve::<dyn AssetRepository>().await;
        let asset = Asset {
            id: AssetId::from_bytes(b"cell"),
            mime_type: "image/png".into(),
            data: b"cell".to_vec(),
        };
        assets.insert_if_missing(&asset).await.unwrap();
        let message_id = Uuid::new_v4();
        let pictures =
            MessagePicture::of_message(message_id, vec![asset.id; MAX_SENT_PICTURES + 1]);

        // Act

        let actual = pictures_by_message(&*assets, pictures).await.unwrap();

        // Assert

        let sent: Vec<_> = actual[&message_id]
            .iter()
            .filter(|picture| picture.asset.is_some())
            .map(|picture| picture.number)
            .collect();
        assert_eq!((2..=MAX_SENT_PICTURES + 1).collect::<Vec<_>>(), sent);
    }
}
