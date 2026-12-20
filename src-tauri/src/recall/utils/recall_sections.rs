use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::entities::recall_section_start::RecallSectionStart;
use crate::recall::utils::section_keys::SectionKeys;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;
use uuid::Uuid;

/// How many words of a part without a heading name it.
const OPENING_WORDS: usize = 6;

/// A part longer than this many times `min_words` is split at its subheadings, or between its
/// paragraphs when it has none, so no stretch of text runs on without a checkpoint.
const MAX_WORDS_PER_MIN_WORDS: f64 = 2.5;

/// A section `find_sections` found, with the words below its headings, which decided where it ends.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FoundSection {
    pub key: SectionKey,
    pub heading: String,
    pub start: ReadingPosition,
    pub end: ReadingPosition,
    pub word_count: u32,
}

impl FoundSection {
    pub fn into_start(self, learning_asset_id: Uuid) -> RecallSectionStart {
        RecallSectionStart {
            id: SectionId {
                learning_asset_id,
                section_key: self.key,
            },
            position: self.start,
            heading: self.heading,
        }
    }
}

/// A learning asset's sections to recall, in order (`top_parts`, `split_long`), joined until each holds
/// `min_words` words, so no text goes without a checkpoint; a short last one joins the one before.
pub fn find_sections(
    blocks: &[LearningAssetBlock],
    heading_level: u8,
    min_words: u32,
) -> Vec<FoundSection> {
    let index = BlockIndex::new(blocks);
    let max_words = if min_words == 0 {
        u32::MAX
    } else {
        (f64::from(min_words) * MAX_WORDS_PER_MIN_WORDS) as u32
    };
    let mut parts = Vec::new();
    for (start, end) in top_parts(blocks, heading_level) {
        split_long(&index, (start, end), max_words, &mut parts);
    }

    let mut sections: Vec<FoundSection> = Vec::new();
    // The section still collecting words, not yet long enough for a checkpoint.
    let mut collecting: Option<Part> = None;
    for part in parts {
        let section = match collecting.take() {
            // Joining would run past `max_words`, and what's collected is enough to recall on its own.
            Some(section)
                if section.words + part.words > max_words && section.words >= min_words / 2 =>
            {
                sections.push(section.into_section(blocks));
                part
            }
            Some(mut section) => {
                section.end = part.end;
                section.words += part.words;
                section
            }
            // A title with nothing below it, right before the next heading, doesn't start a checkpoint.
            None if part.words == 0 => continue,
            None => part,
        };
        // A heading with nothing below it has nothing to recall, even with no minimum.
        if section.words >= min_words.max(1) {
            sections.push(section.into_section(blocks));
        } else {
            collecting = Some(section);
        }
    }
    if let (Some(rest), Some(previous)) = (collecting, sections.last_mut()) {
        previous.end = blocks[rest.end].position;
        previous.word_count += rest.words;
    }
    sections
}

/// The asset's blocks with what every part needs worked out once: each block's section key, and the
/// words before it, so counting a run of blocks takes no time however often it's asked.
struct BlockIndex<'a> {
    blocks: &'a [LearningAssetBlock],
    keys: Vec<SectionKey>,
    /// `words_before[i]` is the words in blocks `..i`; one longer than `blocks`.
    words_before: Vec<u32>,
}

impl<'a> BlockIndex<'a> {
    fn new(blocks: &'a [LearningAssetBlock]) -> Self {
        let mut words_before = Vec::with_capacity(blocks.len() + 1);
        let mut total = 0;
        words_before.push(total);
        for block in blocks {
            total += block_words(block);
            words_before.push(total);
        }
        BlockIndex {
            blocks,
            keys: start_keys(blocks),
            words_before,
        }
    }

    /// The words in blocks `start` to `end`, both included.
    fn words(&self, start: usize, end: usize) -> u32 {
        self.words_before[end + 1] - self.words_before[start]
    }

    /// Blocks `start` to `end`, named after the first: a heading's text, or else its opening words.
    fn part(&self, start: usize, end: usize) -> Part {
        Part {
            start,
            end,
            words: self.words(start, end),
            key: self.keys[start].clone(),
            heading: heading_of(&self.blocks[start..=end]),
        }
    }
}

/// Blocks `start` to `end` (indices into the asset's blocks, both included), named `key`/`heading`.
struct Part {
    start: usize,
    end: usize,
    words: u32,
    key: SectionKey,
    heading: String,
}

impl Part {
    fn into_section(self, blocks: &[LearningAssetBlock]) -> FoundSection {
        FoundSection {
            word_count: self.words,
            start: blocks[self.start].position,
            end: blocks[self.end].position,
            key: self.key,
            heading: self.heading,
        }
    }
}

/// The key of a section starting at each block, by text so edits elsewhere keep a section's recall.
/// The text before the first heading keeps one key, however its opening is rewritten.
pub fn start_keys(blocks: &[LearningAssetBlock]) -> Vec<SectionKey> {
    let mut keys = SectionKeys::default();
    blocks
        .iter()
        .enumerate()
        .map(|(index, block)| match heading_level_of(block) {
            Some(_) => keys.heading(&block.text),
            None if index == 0 => SectionKey::beginning(),
            None => keys.paragraph(&block.text),
        })
        .collect()
}

/// Whether the block is a heading that can start a section: one with text.
pub fn is_heading(block: &LearningAssetBlock) -> bool {
    heading_level_of(block).is_some()
}

/// The text of the key a section starting at `block` gets, before its occurrence.
pub fn key_text(block: &LearningAssetBlock) -> String {
    match heading_level_of(block) {
        Some(_) => SectionKeys::heading_text(&block.text),
        None => SectionKeys::paragraph_text(&block.text),
    }
}

/// The name of a section of `blocks`: its heading's text, or else its opening words.
pub fn heading_of(blocks: &[LearningAssetBlock]) -> String {
    if heading_level_of(&blocks[0]).is_some() {
        blocks[0].text.trim().to_string()
    } else {
        opening_words(blocks)
    }
}

/// The parts at `heading_level` or above, else at the highest level the text has; the text before the
/// first heading is a part of its own, and text without headings is one (split up by `split_long`).
fn top_parts(blocks: &[LearningAssetBlock], heading_level: u8) -> Vec<(usize, usize)> {
    if blocks.is_empty() {
        return Vec::new();
    }
    let Some(highest) = blocks.iter().filter_map(heading_level_of).min() else {
        return vec![(0, blocks.len() - 1)];
    };
    let level = heading_level.max(highest);
    let starts: Vec<usize> = (0..blocks.len())
        .filter(|&index| heading_level_of(&blocks[index]).is_some_and(|found| found <= level))
        .collect();

    let mut parts = Vec::new();
    if starts[0] > 0 {
        parts.push((0, starts[0] - 1));
    }
    for (position, &start) in starts.iter().enumerate() {
        let end = starts
            .get(position + 1)
            .map_or(blocks.len() - 1, |next| next - 1);
        parts.push((start, end));
    }
    parts
}

/// Adds the part to `parts`, or when it holds more than `max_words`, its pieces: split at its highest
/// subheadings, each split again if still long, or between its blocks when it has no subheadings.
fn split_long(
    index: &BlockIndex,
    (start, end): (usize, usize),
    max_words: u32,
    parts: &mut Vec<Part>,
) {
    if index.words(start, end) <= max_words {
        parts.push(index.part(start, end));
        return;
    }
    match subheading_starts(index, start, end) {
        Some(starts) => {
            for (position, &piece_start) in starts.iter().enumerate() {
                let piece_end = starts.get(position + 1).map_or(end, |next| next - 1);
                split_long(index, (piece_start, piece_end), max_words, parts);
            }
        }
        None => {
            // Headings stay with the first block below them; every other block is a piece of its own.
            let first_end = (start..=end)
                .find(|&block| heading_level_of(&index.blocks[block]).is_none())
                .unwrap_or(end);
            parts.push(index.part(start, first_end));
            for block in first_end + 1..=end {
                parts.push(index.part(block, block));
            }
        }
    }
}

/// Where the part's pieces start when split at its highest subheadings that divide it, trying deeper
/// levels in turn; the first starts at `start`, keeping the part's name. `None` when none divide it.
fn subheading_starts(index: &BlockIndex, start: usize, end: usize) -> Option<Vec<usize>> {
    let blocks = index.blocks;
    let mut levels: Vec<u8> = (start + 1..=end)
        .filter_map(|index| heading_level_of(&blocks[index]))
        .collect();
    levels.sort_unstable();
    levels.dedup();
    levels.into_iter().find_map(|level| {
        let mut starts: Vec<usize> = (start + 1..=end)
            .filter(|&index| heading_level_of(&blocks[index]).is_some_and(|found| found <= level))
            .collect();
        // Text before the first subheading keeps the part's name; with none, the first piece takes it.
        if index.words(start, starts[0] - 1) > 0 {
            starts.insert(0, start);
        } else {
            starts[0] = start;
        }
        (starts.len() > 1).then_some(starts)
    })
}

fn heading_level_of(block: &LearningAssetBlock) -> Option<u8> {
    block
        .heading_level
        .filter(|_| !block.text.trim().is_empty())
}

/// A block's words, none for a heading: its own text isn't something to recall.
fn block_words(block: &LearningAssetBlock) -> u32 {
    match heading_level_of(block) {
        Some(_) => 0,
        None => block.text.split_whitespace().count() as u32,
    }
}

fn opening_words(blocks: &[LearningAssetBlock]) -> String {
    let words: Vec<&str> = blocks
        .iter()
        .flat_map(|block| block.text.split_whitespace())
        .take(OPENING_WORDS + 1)
        .collect();
    if words.len() > OPENING_WORDS {
        format!("{}…", words[..OPENING_WORDS].join(" "))
    } else {
        words.join(" ")
    }
}

/// The blocks from `start` to `end`, both included.
pub fn blocks_between(
    blocks: Vec<LearningAssetBlock>,
    start: ReadingPosition,
    end: ReadingPosition,
) -> Vec<LearningAssetBlock> {
    blocks
        .into_iter()
        .filter(|block| (start..=end).contains(&block.position))
        .collect()
}

/// The blocks' text, one paragraph each.
pub fn section_text(blocks: &[LearningAssetBlock]) -> String {
    blocks
        .iter()
        .map(|block| block.text.trim())
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(text: &str) -> SectionKey {
        SectionKey::try_from(text.to_string()).unwrap()
    }

    fn heading(seq: u32, block: u32, level: u8, text: &str) -> LearningAssetBlock {
        LearningAssetBlock {
            is_horizontal_rule: false,
            position: ReadingPosition { split: seq, block },
            heading_level: Some(level),
            text: text.to_string(),
        }
    }

    fn paragraph(seq: u32, block: u32, words: usize) -> LearningAssetBlock {
        LearningAssetBlock {
            is_horizontal_rule: false,
            position: ReadingPosition { split: seq, block },
            heading_level: None,
            text: vec!["word"; words].join(" "),
        }
    }

    #[test]
    fn find_sections_nested_headings_splits_only_at_chosen_level_or_above() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 1, "Book"),
            heading(1, 1, 2, "First"),
            paragraph(1, 2, 10),
            heading(1, 3, 3, "Detail"),
            paragraph(2, 0, 10),
            heading(2, 1, 2, "Second"),
            paragraph(2, 2, 10),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 0);

        // Assert

        assert_eq!(
            vec![
                FoundSection {
                    key: key("first#0"),
                    heading: "First".to_string(),
                    start: ReadingPosition { split: 1, block: 1 },
                    end: ReadingPosition { split: 2, block: 0 },
                    word_count: 20,
                },
                FoundSection {
                    key: key("second#0"),
                    heading: "Second".to_string(),
                    start: ReadingPosition { split: 2, block: 1 },
                    end: ReadingPosition { split: 2, block: 2 },
                    word_count: 10,
                },
            ],
            actual
        );
    }

    #[test]
    fn find_sections_short_section_joins_next_under_first_heading() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 2, "Summary"),
            paragraph(1, 1, 3),
            heading(1, 2, 2, "Summary"),
            paragraph(1, 3, 50),
            heading(1, 4, 2, "Next"),
            paragraph(1, 5, 30),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![
                FoundSection {
                    key: key("summary#0"),
                    heading: "Summary".to_string(),
                    start: ReadingPosition { split: 1, block: 0 },
                    end: ReadingPosition { split: 1, block: 3 },
                    word_count: 53,
                },
                FoundSection {
                    key: key("next#0"),
                    heading: "Next".to_string(),
                    start: ReadingPosition { split: 1, block: 4 },
                    end: ReadingPosition { split: 1, block: 5 },
                    word_count: 30,
                },
            ],
            actual
        );
    }

    #[test]
    fn find_sections_short_last_section_joins_previous() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 2, "Long"),
            paragraph(1, 1, 40),
            heading(1, 2, 2, "Short"),
            paragraph(1, 3, 5),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![(
                "long#0".to_string(),
                ReadingPosition { split: 1, block: 3 },
                45
            )],
            actual
                .into_iter()
                .map(|section| (section.key.to_string(), section.end, section.word_count))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn find_sections_text_shorter_than_minimum_returns_no_section() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 2, "First"),
            paragraph(1, 1, 5),
            heading(1, 2, 2, "Second"),
            paragraph(1, 3, 5),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert!(actual.is_empty());
    }

    #[test]
    fn find_sections_heading_without_blocks_below_returns_no_section() {
        // Arrange

        let blocks = vec![heading(1, 0, 2, "Alone")];

        // Act

        let actual = find_sections(&blocks, 2, 0);

        // Assert

        assert!(actual.is_empty());
    }

    #[test]
    fn find_sections_intro_before_first_heading_joins_first_checkpoint() {
        // Arrange

        let blocks = vec![
            LearningAssetBlock {
                is_horizontal_rule: false,
                position: ReadingPosition { split: 1, block: 0 },
                heading_level: None,
                text: "In 1885 Hermann Ebbinghaus published a study of memory.".to_string(),
            },
            heading(1, 1, 2, "Method"),
            paragraph(1, 2, 30),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![FoundSection {
                key: key("#start"),
                heading: "In 1885 Hermann Ebbinghaus published a…".to_string(),
                start: ReadingPosition { split: 1, block: 0 },
                end: ReadingPosition { split: 1, block: 2 },
                word_count: 39,
            }],
            actual
        );
    }

    #[test]
    fn find_sections_no_heading_at_chosen_level_splits_at_highest_level_present() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 3, "First"),
            paragraph(1, 1, 30),
            heading(1, 2, 4, "Detail"),
            paragraph(1, 3, 30),
            heading(1, 4, 3, "Second"),
            paragraph(1, 5, 30),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 30);

        // Assert

        assert_eq!(
            vec!["first#0".to_string(), "second#0".to_string()],
            actual
                .into_iter()
                .map(|section| section.key.to_string())
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn find_sections_long_text_without_headings_joins_paragraphs_up_to_minimum() {
        // Arrange

        let blocks = vec![
            paragraph(1, 0, 15),
            paragraph(1, 1, 15),
            paragraph(1, 2, 15),
            paragraph(2, 0, 15),
            paragraph(2, 1, 5),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![
                (
                    "#start".to_string(),
                    ReadingPosition { split: 1, block: 1 },
                    30
                ),
                (
                    "#word word word word word word word word#1".to_string(),
                    ReadingPosition { split: 2, block: 1 },
                    35
                ),
            ],
            actual
                .into_iter()
                .map(|section| (section.key.to_string(), section.end, section.word_count))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn find_sections_long_section_splits_at_subheadings_joined_up_to_minimum() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 2, "Map"),
            paragraph(1, 1, 10),
            heading(1, 2, 3, "Assets"),
            paragraph(1, 3, 15),
            heading(1, 4, 3, "Atlas"),
            paragraph(1, 5, 30),
            heading(1, 6, 3, "Sprites"),
            paragraph(1, 7, 25),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![
                (
                    "map#0".to_string(),
                    ReadingPosition { split: 1, block: 3 },
                    25
                ),
                (
                    "atlas#0".to_string(),
                    ReadingPosition { split: 1, block: 5 },
                    30
                ),
                (
                    "sprites#0".to_string(),
                    ReadingPosition { split: 1, block: 7 },
                    25
                ),
            ],
            actual
                .into_iter()
                .map(|section| (section.key.to_string(), section.end, section.word_count))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn find_sections_long_section_with_only_subheading_at_top_splits_between_paragraphs() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 2, "Map"),
            heading(1, 1, 3, "Assets"),
            paragraph(1, 2, 30),
            paragraph(1, 3, 30),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![
                (
                    "map#0".to_string(),
                    ReadingPosition { split: 1, block: 2 },
                    30
                ),
                (
                    "#word word word word word word word word#1".to_string(),
                    ReadingPosition { split: 1, block: 3 },
                    30
                ),
            ],
            actual
                .into_iter()
                .map(|section| (section.key.to_string(), section.end, section.word_count))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn find_sections_short_section_before_long_one_stands_alone_when_joining_runs_past_maximum() {
        // Arrange

        let blocks = vec![
            heading(1, 0, 2, "Short"),
            paragraph(1, 1, 15),
            heading(1, 2, 2, "Long"),
            paragraph(1, 3, 45),
        ];

        // Act

        let actual = find_sections(&blocks, 2, 20);

        // Assert

        assert_eq!(
            vec![("short#0".to_string(), 15), ("long#0".to_string(), 45)],
            actual
                .into_iter()
                .map(|section| (section.key.to_string(), section.word_count))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn blocks_between_range_across_splits_keeps_both_ends() {
        // Arrange

        let blocks = vec![
            paragraph(1, 0, 1),
            paragraph(1, 1, 1),
            paragraph(2, 0, 1),
            paragraph(2, 1, 1),
        ];

        // Act

        let actual = blocks_between(
            blocks,
            ReadingPosition { split: 1, block: 1 },
            ReadingPosition { split: 2, block: 0 },
        );

        // Assert

        assert_eq!(
            vec![(1, 1), (2, 0)],
            actual
                .iter()
                .map(|block| (block.position.split, block.position.block))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn find_sections_paragraph_removed_before_section_keeps_its_key() {
        // Arrange

        let text = |seq: u32, block: u32, opening: &str| LearningAssetBlock {
            is_horizontal_rule: false,
            position: ReadingPosition { split: seq, block },
            heading_level: None,
            text: format!("{opening} {}", vec!["word"; 30].join(" ")),
        };
        let before = vec![text(1, 0, "Alpha"), text(1, 1, "Beta"), text(1, 2, "Gamma")];
        let after = vec![text(1, 0, "Alpha"), text(1, 1, "Gamma")];
        let keys = |blocks: &[LearningAssetBlock]| {
            find_sections(blocks, 2, 20)
                .into_iter()
                .map(|section| section.key.to_string())
                .collect::<Vec<_>>()
        };

        // Act

        let actual = keys(&after);

        // Assert

        assert_eq!(keys(&before).last(), actual.last());
        assert_eq!(
            Some(&"#gamma word word word word word word word#0".to_string()),
            actual.last()
        );
    }
}
