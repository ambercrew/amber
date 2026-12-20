use serde_json::Value;

use crate::elements::utils::lexical_json::{HIGHLIGHT_NODE_TYPE, type_of};

/// What ties an image to the occlusion cards made from it, as `ImageNode` stores it.
const OCCLUSION_FIELDS: [&str; 2] = ["occlusionId", "occlusionTarget"];

/// The nodes without what ties them to elements made from their source: highlights give way to what they
/// hold, and images leave their occlusion.
pub(super) fn detach_from_source(nodes: Vec<Value>) -> Vec<Value> {
    nodes
        .into_iter()
        .flat_map(|mut node| {
            let is_highlight = type_of(&node) == HIGHLIGHT_NODE_TYPE;
            let Some(fields) = node.as_object_mut() else {
                return vec![node];
            };
            for field in OCCLUSION_FIELDS {
                fields.remove(field);
            }
            let Some(Value::Array(children)) = fields.get_mut("children").map(Value::take) else {
                return vec![node];
            };
            let children = detach_from_source(children);
            if is_highlight {
                return children;
            }
            node["children"] = Value::Array(children);
            vec![node]
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn detach_from_source_nested_highlights_and_occluded_image_leaves_plain_content() {
        // Arrange

        let text = |text: &str| json!({"type": "text", "text": text});
        let highlight =
            |children: Value| json!({"type": "highlight", "ids": ["a"], "children": children});
        let image = json!({
            "type": "image", "src": "x", "occlusionId": "o", "occlusionTarget": {"targetKey": "k"}
        });
        let nodes = vec![
            json!({"type": "list", "children": [{"type": "listitem", "children": [
                text("a"),
                highlight(json!([text("b"), highlight(json!([text("c")]))])),
                image
            ]}]}),
        ];

        // Act

        let actual = detach_from_source(nodes);

        // Assert

        let expected = vec![
            json!({"type": "list", "children": [{"type": "listitem", "children": [
                text("a"), text("b"), text("c"), {"type": "image", "src": "x"}
            ]}]}),
        ];
        assert_eq!(expected, actual);
    }
}
