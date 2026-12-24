use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use super::markdown::{CODE_FORMAT, IMAGE_PLACEHOLDER};
use crate::elements::utils::lexical_json::{children_of, type_of};

/// An image as text: `[image 2]`, or `[image]` without its number.
static PLACEHOLDER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[image(?: (\d{1,4}))?\]").unwrap());

/// The image nodes within `node`, in order.
pub(super) fn images_in(node: &Value) -> Vec<Value> {
    if type_of(node) == "image" {
        return vec![node.clone()];
    }
    children_of(node).iter().flat_map(images_in).collect()
}

/// Puts each image's placeholder in its place, numbered on from `count`.
pub(super) fn number_images(node: &mut Value, count: &mut usize) {
    if type_of(node) == "image" {
        *count += 1;
        *node = json!({ "type": "text", "text": format!("[image {count}]") });
    } else if let Some(children) = node["children"].as_array_mut() {
        for child in children {
            number_images(child, count);
        }
    }
}

/// Puts back the image `image_for` gives for each placeholder's number, `None` for one without. Code, and a
/// placeholder it has no image for, stay as they are.
pub(super) fn place_images(
    node: &mut Value,
    image_for: &mut impl FnMut(Option<usize>) -> Option<Value>,
) {
    if type_of(node) == "code" {
        return;
    }
    let Some(children) = node.get_mut("children").and_then(Value::as_array_mut) else {
        return;
    };
    let mut placed = Vec::with_capacity(children.len());
    for mut child in std::mem::take(children) {
        if type_of(&child) == "text" {
            placed.extend(split_at_images(child, image_for));
        } else {
            place_images(&mut child, image_for);
            placed.push(child);
        }
    }
    *children = placed;
}

fn split_at_images(
    node: Value,
    image_for: &mut impl FnMut(Option<usize>) -> Option<Value>,
) -> Vec<Value> {
    let text = node["text"].as_str().unwrap_or_default();
    if node["format"].as_i64().unwrap_or(0) & CODE_FORMAT != 0 {
        return vec![node];
    }
    let with_text = |text: &str| {
        let mut part = node.clone();
        part["text"] = text.into();
        part
    };
    let mut parts = Vec::new();
    let mut at = 0;
    for found in PLACEHOLDER.captures_iter(text) {
        let whole = found.get_match();
        let number = found.get(1).and_then(|number| number.as_str().parse().ok());
        let Some(image) = image_for(number) else {
            continue;
        };
        if at < whole.start() {
            parts.push(with_text(&text[at..whole.start()]));
        }
        parts.push(image);
        at = whole.end();
    }
    if at == 0 {
        return vec![node];
    }
    if at < text.len() {
        parts.push(with_text(&text[at..]));
    }
    parts
}

/// `markdown` with its images' placeholders without their numbers, as `LexicalDocument::markdown` writes them.
pub(crate) fn without_image_numbers(markdown: &str) -> String {
    PLACEHOLDER
        .replace_all(markdown, IMAGE_PLACEHOLDER)
        .into_owned()
}
