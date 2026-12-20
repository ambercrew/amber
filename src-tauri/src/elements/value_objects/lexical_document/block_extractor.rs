use serde_json::Value;

use super::plain_text::node_plain_text;
use super::top_level_blocks::{heading_level, top_level_blocks};
use crate::elements::utils::lexical_json::{HORIZONTAL_RULE_NODE_TYPE, type_of};
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;

/// The top-level blocks of split `seq`'s serialized Lexical editor state, in order, with their plain text.
/// Content that isn't a Lexical state has none.
pub(super) fn extract_blocks(seq: u32, content: &str) -> Vec<LearningAssetBlock> {
    let Some(blocks) = top_level_blocks::<Value>(content) else {
        return Vec::new();
    };

    blocks
        .iter()
        .enumerate()
        .filter_map(|(block, node)| {
            Some(LearningAssetBlock {
                is_horizontal_rule: type_of(node) == HORIZONTAL_RULE_NODE_TYPE,
                position: ReadingPosition {
                    split: seq,
                    block: u32::try_from(block).ok()?,
                },
                heading_level: block_heading_level(node),
                text: node_plain_text(node),
            })
        })
        .collect()
}

fn block_heading_level(node: &Value) -> Option<u8> {
    if type_of(node) != "heading" {
        return None;
    }
    node.get("tag")
        .and_then(Value::as_str)
        .and_then(heading_level)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_blocks_mixed_blocks_returns_each_block_with_text_and_heading_level() {
        // Arrange

        let content = r#"{"root":{"children":[
            {"type":"heading","tag":"h2","children":[{"type":"text","text":"Title"}]},
            {"type":"paragraph","children":[{"type":"text","text":"One "},{"type":"text","text":"two"}]}
        ]}}"#;

        // Act

        let actual = extract_blocks(3, content);

        // Assert

        assert_eq!(
            vec![
                LearningAssetBlock {
                    is_horizontal_rule: false,
                    position: ReadingPosition { split: 3, block: 0 },
                    heading_level: Some(2),
                    text: "Title".to_string(),
                },
                LearningAssetBlock {
                    is_horizontal_rule: false,
                    position: ReadingPosition { split: 3, block: 1 },
                    heading_level: None,
                    text: "One two".to_string(),
                },
            ],
            actual
        );
    }

    #[test]
    fn extract_blocks_invalid_content_returns_no_blocks() {
        // Arrange

        let content = "not json";

        // Act

        let actual = extract_blocks(1, content);

        // Assert

        assert!(actual.is_empty());
    }
}
