//! Reading and writing serialized Lexical nodes as plain JSON.

use serde_json::{Value, json};

/// Mirrors `ClozeHiddenNode.getType()`: what stands in for a hidden part on a front.
pub const CLOZE_HIDDEN_NODE_TYPE: &str = "cloze-hidden";
/// Mirrors `HighlightNode.getType()`: an extract's or a cloze's highlight over the text it was made from.
pub const HIGHLIGHT_NODE_TYPE: &str = "highlight";
/// Mirrors `LinkNode.getType()` of `@lexical/link`.
pub const LINK_NODE_TYPE: &str = "link";
/// Mirrors `CodeNode.getType()` of `@lexical/code-core`.
pub const CODE_BLOCK_NODE_TYPE: &str = "code";
/// Mirrors `CodeHighlightNode.getType()` of `@lexical/code-core`: a highlighted token in a code block.
pub const CODE_TOKEN_NODE_TYPE: &str = "code-highlight";
/// Mirrors `HorizontalRuleNode.getType()` of `@lexical/extension`.
pub const HORIZONTAL_RULE_NODE_TYPE: &str = "horizontalrule";
/// Blocks holding a line of text. Keep in step with `BLOCK_NODE_TYPES` in `offsetToPoint.ts`, so search
/// counts matches in the same text.
pub const TEXT_BLOCK_TYPES: [&str; 4] = ["paragraph", "heading", "listitem", "quote"];

pub fn type_of(node: &Value) -> &str {
    node["type"].as_str().unwrap_or_default()
}

pub fn children_of(node: &Value) -> &[Value] {
    node["children"].as_array().map_or(&[], Vec::as_slice)
}

/// A string field of the node, empty when it has none.
pub fn text_field(node: &Value, name: &str) -> String {
    node[name].as_str().unwrap_or_default().to_string()
}

pub fn document(blocks: Vec<Value>) -> String {
    if blocks.is_empty() {
        return String::new();
    }
    json!({ "root": element("root", blocks) }).to_string()
}

/// The fields Lexical writes on every element.
pub fn element(node_type: &str, children: Vec<Value>) -> Value {
    json!({
        "type": node_type,
        "version": 1,
        "direction": null,
        "format": "",
        "indent": 0,
        "children": children,
    })
}

/// Calls `visit` on each value right inside `node`: an object's fields or an array's items.
pub fn for_each_value(node: &Value, visit: impl FnMut(&Value)) {
    match node {
        Value::Object(fields) => fields.values().for_each(visit),
        Value::Array(items) => items.iter().for_each(visit),
        _ => {}
    }
}

pub fn for_each_value_mut(node: &mut Value, visit: impl FnMut(&mut Value)) {
    match node {
        Value::Object(fields) => fields.values_mut().for_each(visit),
        Value::Array(items) => items.iter_mut().for_each(visit),
        _ => {}
    }
}

/// Visits `node` and every value within it, each before what it holds.
pub fn walk(node: &Value, visit: &mut impl FnMut(&Value)) {
    visit(node);
    for_each_value(node, |value| walk(value, visit));
}

pub fn walk_mut(node: &mut Value, visit: &mut impl FnMut(&mut Value)) {
    visit(node);
    for_each_value_mut(node, |value| walk_mut(value, visit));
}
