use crate::elements::utils::auto_name::truncate_to_words;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::learning_asset_part_start::LearningAssetPartStart;

/// Every spot the asset's `blocks` can be split at, in order.
pub fn find_part_starts(blocks: &[LearningAssetBlock]) -> Vec<LearningAssetPartStart> {
    let mut starts: Vec<LearningAssetPartStart> = Vec::new();
    let mut after_rule = false;
    for block in blocks {
        if block.is_horizontal_rule {
            after_rule = true;
            continue;
        }
        let text = block.text.split_whitespace().collect::<Vec<_>>().join(" ");
        let heading_level = block.heading_level.filter(|_| !text.is_empty());
        if starts.is_empty() || after_rule || heading_level.is_some() {
            starts.push(LearningAssetPartStart {
                position: block.position,
                heading_level,
                after_horizontal_rule: after_rule,
                title: String::new(),
                word_count: 0,
            });
        }
        after_rule = false;

        let Some(start) = starts.last_mut() else {
            continue;
        };
        if heading_level.is_some() {
            start.title = text;
            continue;
        }
        if start.title.is_empty() {
            start.title = truncate_to_words(&text);
        }
        start.word_count += text.split(' ').filter(|word| !word.is_empty()).count() as u32;
    }
    starts
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::elements::value_objects::lexical_document::LexicalDocument;
    use crate::elements::value_objects::reading_position::ReadingPosition;

    fn blocks(json: &str) -> Vec<LearningAssetBlock> {
        LexicalDocument::from(format!(r#"{{"root":{{"children":[{json}]}}}}"#)).blocks(0)
    }

    fn start(
        block: u32,
        heading_level: Option<u8>,
        after_horizontal_rule: bool,
        title: &str,
        word_count: u32,
    ) -> LearningAssetPartStart {
        LearningAssetPartStart {
            position: ReadingPosition { split: 0, block },
            heading_level,
            after_horizontal_rule,
            title: title.to_string(),
            word_count,
        }
    }

    #[test]
    fn find_part_starts_headings_and_rules_returns_a_start_at_each() {
        // Arrange

        let blocks = blocks(
            r#"{"type":"paragraph","children":[{"type":"text","text":"Some intro"}]},
            {"type":"heading","tag":"h2","children":[{"type":"text","text":"One"}]},
            {"type":"paragraph","children":[{"type":"text","text":"a b c"}]},
            {"type":"horizontalrule"},
            {"type":"paragraph","children":[{"type":"text","text":"After it"}]},
            {"type":"horizontalrule"},
            {"type":"heading","tag":"h1","children":[{"type":"text","text":"Two"}]},
            {"type":"horizontalrule"}"#,
        );

        // Act

        let actual = find_part_starts(&blocks);

        // Assert

        assert_eq!(
            vec![
                start(0, None, false, "Some intro", 2),
                start(1, Some(2), false, "One", 3),
                start(4, None, true, "After it", 2),
                start(6, Some(1), true, "Two", 0),
            ],
            actual
        );
    }

    #[test]
    fn find_part_starts_blank_heading_does_not_start_a_part() {
        // Arrange

        let blocks = blocks(
            r#"{"type":"paragraph","children":[{"type":"text","text":"Text"}]},
            {"type":"heading","tag":"h1","children":[]}"#,
        );

        // Act

        let actual = find_part_starts(&blocks);

        // Assert

        assert_eq!(vec![start(0, None, false, "Text", 1)], actual);
    }
}
