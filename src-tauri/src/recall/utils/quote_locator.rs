use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;

/// Quotes shorter than this many characters match too much to point anywhere.
const MIN_QUOTE_CHARS: usize = 8;

/// Where `quote` is in `blocks`: the block it starts in, matching word for word but ignoring case,
/// spacing and typographic quotes and dashes. `None` when the blocks don't contain it, so AI feedback
/// never points at text the section doesn't have.
pub fn locate_quote(blocks: &[LearningAssetBlock], quote: &str) -> Option<ReadingPosition> {
    let needle = longest_part(&normalize(quote));
    if needle.chars().count() < MIN_QUOTE_CHARS {
        return None;
    }

    // Joined with a space, so a quote running from one block into the next is found too; empty blocks
    // are left out, as the AI reads the section without them.
    let texts: Vec<(&LearningAssetBlock, String)> = blocks
        .iter()
        .map(|block| (block, normalize(&block.text)))
        .filter(|(_, text)| !text.is_empty())
        .collect();
    let joined = texts
        .iter()
        .map(|(_, text)| text.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let start = joined.find(&needle)?;

    let mut offset = 0;
    for (block, text) in &texts {
        offset += text.len() + 1;
        if start < offset {
            return Some(block.position);
        }
    }
    None
}

/// A quote cut with an ellipsis is located by its longest part, without the surrounding quote marks
/// and closing punctuation the model may add.
fn longest_part(quote: &str) -> String {
    quote
        .split("...")
        .map(|part| part.trim_matches(|c: char| c.is_whitespace() || "\"'.,;:".contains(c)))
        .max_by_key(|part| part.len())
        .unwrap_or_default()
        .to_string()
}

fn normalize(text: &str) -> String {
    let mapped: String = text
        .chars()
        .map(|c| match c {
            '\u{2018}' | '\u{2019}' | '\u{201A}' | '\u{201B}' | '\u{2032}' => '\'',
            '\u{201C}' | '\u{201D}' | '\u{201E}' | '\u{201F}' | '\u{2033}' => '"',
            '\u{2013}' | '\u{2014}' | '\u{2212}' => '-',
            _ => c,
        })
        .collect::<String>()
        .replace('\u{2026}', "...");
    mapped
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn block(seq: u32, block: u32, text: &str) -> LearningAssetBlock {
        LearningAssetBlock {
            is_horizontal_rule: false,
            position: ReadingPosition { split: seq, block },
            heading_level: None,
            text: text.to_string(),
        }
    }

    #[test]
    fn locate_quote_typographic_quotes_and_case_differ_returns_block() {
        // Arrange

        let blocks = vec![
            block(1, 0, "Intro."),
            block(1, 1, "He served as his own and only “subject”."),
        ];

        // Act

        let actual = locate_quote(&blocks, "\"he served as his OWN and only \"subject\"\"");

        // Assert

        assert_eq!(Some(ReadingPosition { split: 1, block: 1 }), actual);
    }

    #[test]
    fn locate_quote_spanning_two_blocks_returns_block_it_starts_in() {
        // Arrange

        let blocks = vec![
            block(1, 0, "The decline slows"),
            block(2, 0, "after a day."),
        ];

        // Act

        let actual = locate_quote(&blocks, "decline slows after a day");

        // Assert

        assert_eq!(Some(ReadingPosition { split: 1, block: 0 }), actual);
    }

    #[test]
    fn locate_quote_with_ellipsis_locates_longest_part() {
        // Arrange

        let blocks = vec![block(
            1,
            0,
            "Rather than asking what he could recall, he measured savings.",
        )];

        // Act

        let actual = locate_quote(&blocks, "Rather than … he measured savings");

        // Assert

        assert_eq!(Some(ReadingPosition { split: 1, block: 0 }), actual);
    }

    #[test]
    fn locate_quote_spanning_empty_block_returns_block_it_starts_in() {
        // Arrange

        let blocks = vec![
            block(1, 0, "First sentence."),
            block(1, 1, ""),
            block(1, 2, "Second sentence."),
        ];

        // Act

        let actual = locate_quote(&blocks, "First sentence. Second sentence.");

        // Assert

        assert_eq!(Some(ReadingPosition { split: 1, block: 0 }), actual);
    }

    #[test]
    fn locate_quote_paraphrase_returns_none() {
        // Arrange

        let blocks = vec![block(1, 0, "He served as his own and only subject.")];

        // Act

        let actual = locate_quote(&blocks, "He was the only person he tested");

        // Assert

        assert_eq!(None, actual);
    }
}
