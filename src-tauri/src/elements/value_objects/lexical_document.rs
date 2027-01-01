mod anchor_locator;
mod block_extractor;
mod block_range;
mod heading_extractor;
mod highlight_locator;
mod images;
mod markdown;
mod plain_text;
mod source_detacher;
mod top_level_blocks;

use std::ops::{Deref, RangeInclusive};

use serde::de::IgnoredAny;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::elements::utils::lexical_json::{children_of, document};
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::learning_asset_heading::LearningAssetHeading;
use anchor_locator::find_anchor_block;
use block_extractor::extract_blocks;
use block_range::blocks_in_range;
use heading_extractor::extract_headings;
use highlight_locator::find_highlight_block;
pub(crate) use images::without_image_numbers;
use images::{images_in, number_images, place_images};
use markdown::{block_markdowns, blocks_markdown};
/// For a node within a document, as when taking blocks out of one.
pub(crate) use plain_text::is_blank_node;
use plain_text::{node_plain_text, node_plain_text_hiding_clozes};
use source_detacher::detach_from_source;
use top_level_blocks::top_level_blocks;

/// What an editor holds: a serialized Lexical editor state, stored and sent as its JSON text. Empty when
/// nothing was ever written, which isn't JSON.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(transparent)]
pub struct LexicalDocument(String);

impl LexicalDocument {
    /// A document of these top-level blocks; empty when there are none.
    pub fn from_blocks(blocks: Vec<Value>) -> Self {
        Self(document(blocks))
    }

    /// A copy of the top-level blocks at each range of the document beside it, in order, belonging to a new
    /// element: without highlights or image occlusions, as `$prepareCopiedContent` does in an editor.
    pub fn copy_of_ranges<'a>(
        ranges: impl IntoIterator<Item = (&'a LexicalDocument, RangeInclusive<u32>)>,
    ) -> Self {
        let blocks = ranges
            .into_iter()
            .flat_map(|(source, range)| blocks_in_range(source, range))
            .collect();
        Self::from_blocks(detach_from_source(blocks))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn into_string(self) -> String {
        self.0
    }

    /// The parsed JSON, or `None` when it's empty or not JSON.
    pub fn parse(&self) -> Option<Value> {
        serde_json::from_str(&self.0).ok()
    }

    /// Its text, a line per block, as search and naming read it.
    pub fn plain_text(&self) -> String {
        self.parse()
            .map(|root| node_plain_text(&root))
            .unwrap_or_default()
    }

    /// Its content as Markdown with TeX math, for the AI to read; images read as `[image]`.
    pub fn markdown(&self) -> String {
        self.parse()
            .map(|root| blocks_markdown(&root["root"]))
            .unwrap_or_default()
    }

    /// Each top-level block as Markdown, blank for one that shows nothing.
    pub fn block_markdowns(&self) -> Vec<String> {
        self.parse()
            .map(|root| block_markdowns(&root["root"]))
            .unwrap_or_default()
    }

    /// Its image nodes, in order.
    pub fn images(&self) -> Vec<Value> {
        self.parse()
            .map(|root| images_in(&root["root"]))
            .unwrap_or_default()
    }

    /// A copy with each image as the text `[image 1]`, numbered on from `count`.
    pub fn numbering_images(&self, count: &mut usize) -> Self {
        self.map_root(|root| number_images(root, count))
    }

    /// A copy with each `[image 1]`, or `[image]`, as the image `image_for` gives for its number, if any.
    pub fn placing_images(
        &self,
        mut image_for: impl FnMut(Option<usize>) -> Option<Value>,
    ) -> Self {
        self.map_root(|root| place_images(root, &mut image_for))
    }

    /// A copy with its root changed; the same when it isn't JSON.
    fn map_root(&self, change: impl FnOnce(&mut Value)) -> Self {
        let Some(mut document) = self.parse() else {
            return self.clone();
        };
        change(&mut document["root"]);
        Self(document.to_string())
    }

    /// This document's blocks, then `other`'s.
    pub fn followed_by(&self, other: &LexicalDocument) -> Self {
        let blocks = [self, other]
            .into_iter()
            .filter_map(LexicalDocument::parse)
            .flat_map(|root| children_of(&root["root"]).to_vec())
            .collect();
        Self::from_blocks(blocks)
    }

    /// Its text with each hidden cloze as `placeholder`.
    pub fn plain_text_hiding_clozes(&self, placeholder: &str) -> String {
        self.parse()
            .map(|root| node_plain_text_hiding_clozes(&root, placeholder))
            .unwrap_or_default()
    }

    /// Whether it shows nothing: no text, image, equation or the like.
    pub fn is_blank(&self) -> bool {
        self.0.trim().is_empty()
            || self
                .parse()
                .is_some_and(|root| is_blank_node(&root["root"]))
    }

    /// Its number of top-level blocks, stored as a split's `block_count`.
    pub fn top_level_block_count(&self) -> u32 {
        top_level_blocks::<IgnoredAny>(&self.0)
            .map_or(0, |blocks| u32::try_from(blocks.len()).unwrap_or(u32::MAX))
    }

    /// The headings of the split `seq` this document holds.
    pub fn headings(&self, seq: u32) -> Vec<LearningAssetHeading> {
        extract_headings(seq, &self.0)
    }

    /// The top-level blocks of the split `seq` this document holds.
    pub fn blocks(&self, seq: u32) -> Vec<LearningAssetBlock> {
        extract_blocks(seq, &self.0)
    }

    /// The top-level block holding the highlight of the element `element_id`, if any.
    pub fn highlight_block(&self, element_id: &str) -> Option<u32> {
        find_highlight_block(&self.0, element_id)
    }

    /// The top-level block holding the node an imported in-document link to `anchor` points to, if any.
    pub fn anchor_block(&self, anchor: &str) -> Option<u32> {
        find_anchor_block(&self.0, anchor)
    }
}

impl Deref for LexicalDocument {
    type Target = str;

    fn deref(&self) -> &str {
        &self.0
    }
}

impl From<String> for LexicalDocument {
    fn from(json: String) -> Self {
        Self(json)
    }
}

impl From<&str> for LexicalDocument {
    fn from(json: &str) -> Self {
        Self(json.to_string())
    }
}

impl From<LexicalDocument> for String {
    fn from(document: LexicalDocument) -> Self {
        document.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copy_of_ranges_several_documents_joins_their_blocks_in_order() {
        // Arrange

        let of = |texts: &[&str]| {
            LexicalDocument::from_blocks(
                texts
                    .iter()
                    .map(|text| serde_json::json!({"type": "paragraph", "text": text}))
                    .collect(),
            )
        };
        let (first, second) = (of(&["a", "b", "c"]), of(&["d", "e"]));

        // Act

        let actual = LexicalDocument::copy_of_ranges([(&first, 1..=2), (&second, 0..=0)]);

        // Assert

        assert_eq!(of(&["b", "c", "d"]), actual);
    }

    #[test]
    fn plain_text_single_paragraph_returns_text() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"paragraph","children":[{"type":"text","text":"Hello world"}]}]}}"#;

        // Act

        let actual = LexicalDocument::from(content).plain_text();

        // Assert

        assert_eq!("Hello world", actual);
    }

    #[test]
    fn plain_text_multiple_paragraphs_returns_newline_separated_text() {
        // Arrange

        let content = r#"{"root":{"children":[
            {"type":"paragraph","children":[{"type":"text","text":"First"}]},
            {"type":"paragraph","children":[{"type":"text","text":"Second"}]}
        ]}}"#;

        // Act

        let actual = LexicalDocument::from(content).plain_text();

        // Assert

        assert_eq!("First\nSecond", actual);
    }

    #[test]
    fn plain_text_nested_children_returns_concatenated_text() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"listitem","children":[
            {"type":"text","text":"nested "},
            {"type":"text","text":"text"}
        ]}]}}"#;

        // Act

        let actual = LexicalDocument::from(content).plain_text();

        // Assert

        assert_eq!("nested text", actual);
    }

    #[test]
    fn plain_text_invalid_json_returns_empty_string() {
        // Arrange

        let content = "not json";

        // Act

        let actual = LexicalDocument::from(content).plain_text();

        // Assert

        assert_eq!("", actual);
    }

    #[test]
    fn plain_text_hiding_clozes_hidden_cloze_returns_placeholder_in_its_place() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"paragraph","children":[
            {"type":"text","text":"The capital is "},
            {"type":"cloze-hidden","text":"[...]","hiddenText":"Paris"},
            {"type":"text","text":"."}
        ]}]}}"#;

        // Act

        let actual = LexicalDocument::from(content).plain_text_hiding_clozes("...");

        // Assert

        assert_eq!("The capital is ....", actual);
    }

    #[test]
    fn plain_text_hiding_clozes_cloze_over_lines_of_code_returns_placeholder_in_its_place() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"code","children":[
            {"type":"code-highlight","text":"a = {{f("},
            {"type":"linebreak"},
            {"type":"code-highlight","text":"1)}};"}
        ]}]}}"#;

        // Act

        let actual = LexicalDocument::from(content).plain_text_hiding_clozes("...");

        // Assert

        assert_eq!("a = ...;", actual);
    }

    #[test]
    fn plain_text_cloze_syntax_is_hidden_only_when_asked() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"paragraph","children":[
            {"type":"text","text":"{{Paris::city}}"},
            {"type":"text","text":" is big"}
        ]}]}}"#;

        // Act

        let actual = (
            LexicalDocument::from(content).plain_text(),
            LexicalDocument::from(content).plain_text_hiding_clozes("..."),
        );

        // Assert

        assert_eq!(
            (
                "{{Paris::city}} is big".to_string(),
                "... is big".to_string()
            ),
            actual
        );
    }

    #[test]
    fn is_blank_content_with_and_without_anything_to_show_tells_them_apart() {
        // Arrange

        let of = |leaf: &str| {
            format!(r#"{{"root":{{"children":[{{"type":"paragraph","children":[{leaf}]}}]}}}}"#)
        };
        let contents = [
            String::new(),
            of(""),
            of(r#"{"type":"text","text":"  "},{"type":"linebreak"}"#),
            of(r#"{"type":"text","text":"a"}"#),
            of(r#"{"type":"image","src":"x"}"#),
        ];

        // Act

        let actual = contents.map(|content| LexicalDocument::from(content).is_blank());

        // Assert

        assert_eq!([true, true, true, false, false], actual);
    }

    #[test]
    fn plain_text_no_text_nodes_returns_empty_string() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"paragraph","children":[]}]}}"#;

        // Act

        let actual = LexicalDocument::from(content).plain_text();

        // Assert

        assert_eq!("", actual);
    }

    #[test]
    fn top_level_block_count_multiple_blocks_returns_count() {
        // Arrange

        let content = r#"{"root":{"children":[
            {"type":"paragraph","children":[{"type":"text","text":"First"}]},
            {"type":"heading","children":[]},
            {"type":"paragraph","children":[]}
        ]}}"#;

        // Act

        let actual = LexicalDocument::from(content).top_level_block_count();

        // Assert

        assert_eq!(3, actual);
    }

    #[test]
    fn top_level_block_count_nested_children_counts_only_top_level() {
        // Arrange

        let content = r#"{"root":{"children":[
            {"type":"list","children":[{"type":"listitem","children":[]},{"type":"listitem","children":[]}]}
        ]}}"#;

        // Act

        let actual = LexicalDocument::from(content).top_level_block_count();

        // Assert

        assert_eq!(1, actual);
    }

    #[test]
    fn top_level_block_count_invalid_json_returns_zero() {
        // Arrange

        let content = "not json";

        // Act

        let actual = LexicalDocument::from(content).top_level_block_count();

        // Assert

        assert_eq!(0, actual);
    }

    #[test]
    fn top_level_block_count_without_root_children_returns_zero() {
        // Arrange

        let content = "{}";

        // Act

        let actual = LexicalDocument::from(content).top_level_block_count();

        // Assert

        assert_eq!(0, actual);
    }
}
