//! Reading an image occlusion card's one text as a question and an answer, and back.

use serde_json::Value;

use crate::elements::utils::lexical_json::{children_of, element, walk, walk_mut};
use crate::elements::value_objects::card_sides::CardSides;
use crate::elements::value_objects::lexical_document::{LexicalDocument, is_blank_node};

/// Mirrors `SerializedImageNode.occlusionTarget` on the frontend: which mask a card's image quizzes.
const TARGET_FIELD: &str = "occlusionTarget";

/// The text and extra of a card made as two sides: the back's revealed copy of the front's image is dropped,
/// as the image is revealed in place, and what else the back holds is the extra.
pub fn occlusion_from_sides(
    front: LexicalDocument,
    back: LexicalDocument,
) -> (LexicalDocument, Option<LexicalDocument>) {
    let mut images = Vec::new();
    collect_quizzed_images(&front.parse().unwrap_or_default(), &mut images);
    let mut parsed = back.parse().unwrap_or_default();
    let repeats_image = parsed
        .get_mut("root")
        .is_some_and(|root| remove_images(root, &images));
    let extra = if repeats_image {
        parsed.to_string().into()
    } else {
        back
    };
    (front, Some(extra).filter(|extra| !extra.is_blank()))
}

/// A card's text with its image masked, and the image revealed above the extra.
pub fn sides_of_occlusion(text: &LexicalDocument, extra: Option<&LexicalDocument>) -> CardSides {
    let mut front = text.parse().unwrap_or_default();
    let mut images = Vec::new();
    collect_quizzed_images(&front, &mut images);
    if images.is_empty() {
        return CardSides {
            front: text.clone(),
            back: extra.cloned().unwrap_or_default(),
        };
    }
    set_revealed(&mut front, false);
    let mut blocks: Vec<Value> = images
        .into_iter()
        .map(|mut image| {
            set_revealed(&mut image, true);
            element("paragraph", vec![image])
        })
        .collect();
    let extra = extra.and_then(LexicalDocument::parse).unwrap_or_default();
    blocks.extend_from_slice(children_of(&extra["root"]));
    CardSides {
        front: front.to_string().into(),
        back: LexicalDocument::from_blocks(blocks),
    }
}

/// Whether a front holds an image quizzing a mask, as an image occlusion card's does.
pub fn quizzes_an_image(front: &LexicalDocument) -> bool {
    let mut images = Vec::new();
    collect_quizzed_images(&front.parse().unwrap_or_default(), &mut images);
    !images.is_empty()
}

fn collect_quizzed_images(node: &Value, out: &mut Vec<Value>) {
    walk(node, &mut |value| {
        if value[TARGET_FIELD].is_object() {
            out.push(value.clone());
        }
    });
}

fn quizzes_the_same(a: &Value, b: &Value) -> bool {
    a[TARGET_FIELD].is_object()
        && a["occlusionId"] == b["occlusionId"]
        && a[TARGET_FIELD]["targetKey"] == b[TARGET_FIELD]["targetKey"]
}

/// Removes the images quizzing what one of `images` does, with the blocks that leaves empty; whether it did.
fn remove_images(node: &mut Value, images: &[Value]) -> bool {
    let Some(children) = node.get_mut("children").and_then(Value::as_array_mut) else {
        return false;
    };
    let mut removed = false;
    children.retain_mut(|child| {
        if images.iter().any(|image| quizzes_the_same(child, image)) {
            removed = true;
            return false;
        }
        let removed_within = remove_images(child, images);
        removed |= removed_within;
        !(removed_within && is_blank_node(child))
    });
    removed
}

fn set_revealed(node: &mut Value, revealed: bool) {
    walk_mut(node, &mut |value| {
        if value[TARGET_FIELD].is_object() {
            value[TARGET_FIELD]["revealed"] = revealed.into();
        }
    });
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn image(target_key: &str, revealed: bool) -> Value {
        json!({
            "type": "image",
            "src": "amber-asset:a",
            "occlusionId": "o",
            "occlusionTarget": { "targetKey": target_key, "revealed": revealed },
        })
    }

    fn paragraph(children: Vec<Value>) -> Value {
        element("paragraph", children)
    }

    fn text(text: &str) -> Value {
        json!({ "type": "text", "text": text })
    }

    #[test]
    fn occlusion_from_sides_back_only_reveals_the_image_returns_no_extra() {
        // Arrange

        let side = |revealed| {
            LexicalDocument::from_blocks(vec![
                paragraph(vec![image("a", revealed)]),
                paragraph(vec![]),
            ])
        };

        // Act

        let actual = occlusion_from_sides(side(false), side(true));

        // Assert

        assert_eq!((side(false), None), actual);
    }

    #[test]
    fn occlusion_from_sides_notes_on_the_back_become_the_extra() {
        // Arrange

        let front = LexicalDocument::from_blocks(vec![paragraph(vec![image("a", false)])]);
        let back = LexicalDocument::from_blocks(vec![
            paragraph(vec![image("a", true)]),
            paragraph(vec![text("note")]),
        ]);

        // Act

        let (_, extra) = occlusion_from_sides(front, back);

        // Assert

        assert_eq!(
            Some(LexicalDocument::from_blocks(vec![paragraph(vec![text(
                "note"
            )])])),
            extra
        );
    }

    #[test]
    fn occlusion_from_sides_back_holds_another_image_keeps_it() {
        // Arrange

        let front = LexicalDocument::from_blocks(vec![paragraph(vec![text("no image")])]);
        let back = LexicalDocument::from_blocks(vec![paragraph(vec![image("a", true)])]);

        // Act

        let (_, extra) = occlusion_from_sides(front, back.clone());

        // Assert

        assert_eq!(Some(back), extra);
    }

    #[test]
    fn sides_of_occlusion_read_back_returns_the_same_text_and_extra() {
        // Arrange

        let card_text =
            LexicalDocument::from_blocks(vec![paragraph(vec![image("a", false), text("caption")])]);
        let extra = LexicalDocument::from_blocks(vec![paragraph(vec![text("note")])]);

        // Act

        let sides = sides_of_occlusion(&card_text, Some(&extra));

        // Assert

        let expected_back = LexicalDocument::from_blocks(vec![
            paragraph(vec![image("a", true)]),
            paragraph(vec![text("note")]),
        ]);
        assert_eq!(expected_back, sides.back);
        assert_eq!(
            (card_text, Some(extra)),
            occlusion_from_sides(sides.front, sides.back)
        );
    }
}
