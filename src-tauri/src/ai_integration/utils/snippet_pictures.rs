//! The pictures a context snippet was taken with.

use crate::{
    ai_integration::value_objects::chat_picture::ChatPicture,
    assets::value_objects::asset_id::{ASSET_SRC_PREFIX, AssetId},
};

/// `snippet` with each picture in it, stored as `![](amber-asset:<id>)`, named as the model knows it: by its number
/// among the message's `pictures`.
pub fn name_pictures(snippet: &str, pictures: &[ChatPicture]) -> String {
    let opening = format!("![]({ASSET_SRC_PREFIX}");
    let mut parts = snippet.split(&opening);
    let mut named = parts.next().unwrap_or_default().to_string();

    for part in parts {
        let reference = part
            .split_once(')')
            .and_then(|(id, rest)| Some((AssetId::try_from(id.to_string()).ok()?, rest)));

        match reference {
            Some((id, rest)) => {
                named.push_str(&picture_name(&id, pictures));
                named.push_str(rest);
            }
            // Text that only looks like a picture stays as it is.
            None => {
                named.push_str(&opening);
                named.push_str(part);
            }
        }
    }

    named
}

fn picture_name(id: &AssetId, pictures: &[ChatPicture]) -> String {
    pictures
        .iter()
        .find(|picture| picture.id == *id)
        // The user can take a picture off a message and keep the snippet.
        .map_or("[A picture that isn't attached]".to_string(), |picture| {
            format!("[Picture {}]", picture.number)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn name_pictures_attached_and_removed_ones_told_apart() {
        // Arrange

        let [cell, leaf] = [b"cell", b"leaf"].map(|data| AssetId::from_bytes(data));
        let snippet = format!(
            "A cell: ![](amber-asset:{}) and a leaf: ![](amber-asset:{})",
            cell.as_str(),
            leaf.as_str()
        );
        let pictures = [ChatPicture {
            id: cell,
            number: 3,
            asset: None,
        }];

        // Act

        let actual = name_pictures(&snippet, &pictures);

        // Assert

        assert_eq!(
            "A cell: [Picture 3] and a leaf: [A picture that isn't attached]",
            actual
        );
    }

    #[test]
    fn name_pictures_text_that_only_looks_like_one_returns_it_unchanged() {
        // Arrange

        let snippet = "Write ![](amber-asset:id) or ![](amber-asset:";

        // Act

        let actual = name_pictures(snippet, &[]);

        // Assert

        assert_eq!(snippet, actual);
    }
}
