use serde_json::Value;

use crate::elements::utils::cloze_syntax::{BlockKind, hide_clozes_in};
use crate::elements::utils::lexical_json::{
    CLOZE_HIDDEN_NODE_TYPE, TEXT_BLOCK_TYPES, for_each_value, type_of,
};

/// Leaves that show nothing by themselves.
const BLANK_LEAF_TYPES: [&str; 2] = ["linebreak", "tab"];

/// The plain text of one already-parsed Lexical node and its descendants, without knowing Lexical's schema:
/// every `text` string is a leaf, every object and array is walked, and block nodes end with a newline.
pub(super) fn node_plain_text(node: &Value) -> String {
    node_text(node, None)
}

/// Like [`node_plain_text`], but each cloze, `{{answer::hint}}` or a placeholder on a front, reads as
/// `cloze_placeholder`.
pub(super) fn node_plain_text_hiding_clozes(node: &Value, cloze_placeholder: &str) -> String {
    hide_clozes_in(
        &node_text(node, Some(cloze_placeholder)),
        cloze_placeholder,
        BlockKind::Text,
    )
}

fn node_text(node: &Value, cloze_placeholder: Option<&str>) -> String {
    let mut out = String::new();
    walk(node, &mut out, cloze_placeholder);
    out.trim().to_string()
}

/// Whether an already-parsed node shows nothing: no text, image, equation or the like.
pub(crate) fn is_blank_node(node: &Value) -> bool {
    if let Some(children) = node["children"].as_array() {
        return children.iter().all(is_blank_node);
    }
    match node["text"].as_str() {
        Some(text) => text.trim().is_empty(),
        None => BLANK_LEAF_TYPES.contains(&type_of(node)),
    }
}

fn walk(node: &Value, out: &mut String, cloze_placeholder: Option<&str>) {
    let node_type = type_of(node);
    if let Some(placeholder) = cloze_placeholder
        && node_type == CLOZE_HIDDEN_NODE_TYPE
    {
        out.push_str(placeholder);
        return;
    }
    if let Some(text) = node["text"].as_str() {
        out.push_str(text);
    }
    let start = out.len();
    for_each_value(node, |value| walk(value, out, cloze_placeholder));
    // On its own, as its clozes are read a little differently from the text's.
    if let Some(placeholder) = cloze_placeholder
        && BlockKind::of(node) == BlockKind::Code
    {
        let code = out.split_off(start);
        out.push_str(&hide_clozes_in(&code, placeholder, BlockKind::Code));
    }
    if TEXT_BLOCK_TYPES.contains(&node_type) {
        out.push('\n');
    }
}
