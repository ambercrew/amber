use serde::Deserialize;
use serde_json::Value;

use crate::elements::utils::plain_text_extractor::node_plain_text;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;

#[derive(Deserialize)]
struct EditorState {
    root: Root,
}

#[derive(Deserialize)]
struct Root {
    #[serde(default)]
    children: Vec<Value>,
}

/// The top-level blocks of split `seq`'s serialized Lexical editor state, in order, with their plain text.
/// Content that isn't a Lexical state has none.
pub fn extract_blocks(seq: u32, content: &str) -> Vec<LearningAssetBlock> {
    let Ok(state) = serde_json::from_str::<EditorState>(content) else {
        return Vec::new();
    };

    state
        .root
        .children
        .iter()
        .enumerate()
        .filter_map(|(block, node)| {
            Some(LearningAssetBlock {
                position: ReadingPosition {
                    split: seq,
                    block: u32::try_from(block).ok()?,
                },
                heading_level: heading_level(node),
                text: node_plain_text(node),
            })
        })
        .collect()
}

fn heading_level(node: &Value) -> Option<u8> {
    if node.get("type").and_then(Value::as_str) != Some("heading") {
        return None;
    }
    node.get("tag")
        .and_then(Value::as_str)
        .and_then(|tag| tag.strip_prefix('h')?.parse::<u8>().ok())
        .filter(|level| (1..=6).contains(level))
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
                    position: ReadingPosition { split: 3, block: 0 },
                    heading_level: Some(2),
                    text: "Title".to_string(),
                },
                LearningAssetBlock {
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
