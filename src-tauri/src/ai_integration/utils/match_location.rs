use std::ops::Range;

use crate::ai_integration::services::element_reader::{BlockOffset, MAX_READ_CHARS};
use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::search::utils::text_matches::find_matches;

/// How much is kept before a match in a block too long for one read.
const LEAD_CHARS: usize = 1_000;

/// Where `document` holds the text for the time `nth`, counted from 0. It's looked for in the plain text, as
/// searches do, since formatting may split it in the Markdown.
pub fn locate_match(document: &LexicalDocument, query: &str, nth: usize) -> Option<BlockOffset> {
    let mut left = nth;
    for block in document.blocks(0) {
        let count = find_matches(&block.text, query, false).len();
        if left < count {
            let index = block.position.block;
            let markdown = document.block_markdowns().into_iter().nth(index as usize)?;
            return Some(BlockOffset {
                block: index,
                offset: offset_of(&markdown, &block.text, query, left),
            });
        }
        left -= count;
    }
    None
}

/// How much of a block to skip to read the text it holds: none unless the block is too long for one read.
fn offset_of(markdown: &str, plain_text: &str, query: &str, nth: usize) -> u32 {
    let length = markdown.chars().count();
    if length <= MAX_READ_CHARS {
        return 0;
    }
    let in_markdown = find_matches(markdown, query, false);
    let in_text = find_matches(plain_text, query, false);
    let chars_before = |text: &str, matches: &[Range<usize>]| {
        matches
            .get(nth)
            .map_or(0, |range| text[..range.start].chars().count())
    };
    let position = if in_markdown.len() == in_text.len() {
        chars_before(markdown, &in_markdown)
    } else {
        // Formatting splits some, so it's about as far along as in the plain text.
        chars_before(plain_text, &in_text) * length / plain_text.chars().count().max(1)
    };
    position.saturating_sub(LEAD_CHARS) as u32
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    fn document(texts: Value) -> LexicalDocument {
        LexicalDocument::from_blocks(vec![json!({ "type": "paragraph", "children": texts })])
    }

    #[test]
    fn locate_match_late_in_a_long_block_skipped_to_shortly_before_it() {
        // Arrange

        let long = format!("{}needle", "a".repeat(MAX_READ_CHARS * 2));
        let document = document(json!([{ "type": "text", "text": long }]));

        // Act

        let actual = locate_match(&document, "needle", 0);

        // Assert

        let offset = (MAX_READ_CHARS * 2 - LEAD_CHARS) as u32;
        assert_eq!(Some(BlockOffset { block: 0, offset }), actual);
    }

    #[test]
    fn locate_match_split_by_formatting_found_it() {
        // Arrange

        let document = document(json!([
            { "type": "text", "text": "cell", "format": 1 },
            { "type": "text", "text": " wall" },
        ]));

        // Act

        let actual = locate_match(&document, "cell wall", 0);

        // Assert

        assert_eq!(Some(BlockOffset::default()), actual);
    }
}
