use serde_json::Value;
use serde_json::value::RawValue;

use super::top_level_blocks::top_level_blocks;

/// The index of the top-level block in a serialized Lexical state holding the node an imported
/// in-document link points to: the one whose `anchors` node state (`"$": {"anchors": […]}`) lists `anchor`.
pub(super) fn find_anchor_block(content: &str, anchor: &str) -> Option<u32> {
    let blocks = top_level_blocks::<&RawValue>(content)?;
    // Only blocks naming the anchor, JSON-escaped as the raw text holds it, are parsed.
    let needle = serde_json::to_string(anchor).ok()?;
    let block = blocks.iter().position(|raw| {
        raw.get().contains(&needle)
            && serde_json::from_str::<Value>(raw.get())
                .is_ok_and(|node| holds_anchor(&node, anchor))
    })?;
    u32::try_from(block).ok()
}

fn holds_anchor(node: &Value, anchor: &str) -> bool {
    let is_match = node
        .get("$")
        .and_then(|state| state.get("anchors"))
        .and_then(Value::as_array)
        .is_some_and(|anchors| anchors.iter().any(|a| a.as_str() == Some(anchor)));
    is_match
        || node
            .get("children")
            .and_then(Value::as_array)
            .is_some_and(|children| children.iter().any(|child| holds_anchor(child, anchor)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state(blocks: &str) -> String {
        format!(r#"{{"root":{{"type":"root","children":[{blocks}]}}}}"#)
    }

    #[test]
    fn find_anchor_block_anchor_on_top_level_block_returns_its_index() {
        // Arrange

        let content = state(
            r#"{"type":"paragraph","children":[{"type":"text","text":"a"}]},
               {"type":"heading","tag":"h2","$":{"anchors":["intro","methods"]},"children":[]}"#,
        );

        // Act

        let actual = find_anchor_block(&content, "methods");

        // Assert

        assert_eq!(Some(1), actual);
    }

    #[test]
    fn find_anchor_block_anchor_in_nested_block_returns_its_top_level_block() {
        // Arrange

        let content = state(
            r#"{"type":"paragraph","children":[]},
               {"type":"list","children":[{"type":"listitem","$":{"anchors":["fn:1"]},"children":[]}]}"#,
        );

        // Act

        let actual = find_anchor_block(&content, "fn:1");

        // Assert

        assert_eq!(Some(1), actual);
    }

    #[test]
    fn find_anchor_block_anchor_only_in_text_returns_none() {
        // Arrange

        let content =
            state(r#"{"type":"paragraph","children":[{"type":"text","text":"methods"}]}"#);

        // Act

        let actual = find_anchor_block(&content, "methods");

        // Assert

        assert_eq!(None, actual);
    }

    #[test]
    fn find_anchor_block_anchor_with_quote_and_backslash_returns_its_index() {
        // Arrange

        let content = state(r#"{"type":"paragraph","$":{"anchors":["a\"b\\c"]},"children":[]}"#);

        // Act

        let actual = find_anchor_block(&content, r#"a"b\c"#);

        // Assert

        assert_eq!(Some(0), actual);
    }

    #[test]
    fn find_anchor_block_invalid_json_returns_none() {
        // Arrange

        let content = "not json";

        // Act

        let actual = find_anchor_block(content, "methods");

        // Assert

        assert_eq!(None, actual);
    }
}
