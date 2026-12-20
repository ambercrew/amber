use std::collections::{BTreeSet, HashMap, HashSet};

use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::entities::recall_section_start::RecallSectionStart;
use crate::recall::utils::recall_sections::{
    find_sections, heading_of, is_heading, key_text, start_keys,
};
use crate::recall::value_objects::recall_section::RecallSection;
use crate::recall::value_objects::recall_section_settings::RecallSectionSettings;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;
use uuid::Uuid;

/// The sections the starts mark out, each ending at the block before the next start and the last at
/// the asset's last block. `block_counts` is each split's `(seq, block_count)`, in order.
pub fn sections_from_starts(
    mut starts: Vec<RecallSectionStart>,
    block_counts: &[(u32, u32)],
) -> Vec<RecallSection> {
    starts.sort_by_key(|start| start.position);
    let next_positions: Vec<Option<ReadingPosition>> = starts
        .iter()
        .skip(1)
        .map(|next| Some(next.position))
        .chain([None])
        .collect();
    starts
        .into_iter()
        .zip(next_positions)
        .filter_map(|(start, next)| {
            let end = block_before(next, block_counts)?;
            // A start past its split's blocks, as content synced before its sections, marks out nothing.
            (start.position <= end && exists(start.position, block_counts)).then_some(
                RecallSection {
                    key: start.id.section_key,
                    heading: start.heading,
                    start: start.position,
                    end,
                },
            )
        })
        .collect()
}

/// The last block before `position`, or the asset's last block when it's `None`.
fn block_before(
    position: Option<ReadingPosition>,
    block_counts: &[(u32, u32)],
) -> Option<ReadingPosition> {
    block_counts.iter().rev().find_map(|&(seq, count)| {
        let below = match position {
            Some(position) if seq > position.split => 0,
            Some(position) if seq == position.split => count.min(position.block),
            _ => count,
        };
        below
            .checked_sub(1)
            .map(|block| ReadingPosition { split: seq, block })
    })
}

fn exists(position: ReadingPosition, block_counts: &[(u32, u32)]) -> bool {
    block_counts
        .iter()
        .any(|&(seq, count)| seq == position.split && position.block < count)
}

/// What matching a start in another split than its own costs, so its own split is searched first.
const OTHER_SPLIT_COST: u64 = 1 << 20;
/// What leaving a start unmatched costs, more than any match, so as many as possible are matched.
const UNMATCHED_COST: u64 = 1 << 40;

/// Places the sections afresh with `find_sections`, keeping each `protected` one (recalled, skipped or
/// removed) where `current` has it, so a change of settings never moves or hides the reader's work.
pub fn place(
    learning_asset_id: Uuid,
    blocks: &[LearningAssetBlock],
    settings: RecallSectionSettings,
    current: Vec<RecallSectionStart>,
    protected: &HashSet<SectionKey>,
) -> Vec<RecallSectionStart> {
    let mut placed = Placed::default();
    for start in current {
        if protected.contains(&start.id.section_key) {
            placed.add(start);
        }
    }
    // One without a start, as one recalled before its asset was placed, is found by its key's text.
    for (index, key) in start_keys(blocks).into_iter().enumerate() {
        if protected.contains(&key) {
            let heading = heading_of(&blocks[index..]);
            let position = blocks[index].position;
            placed.add(RecallSectionStart {
                id: SectionId {
                    learning_asset_id,
                    section_key: key,
                },
                position,
                heading,
            });
        }
    }
    for section in find_sections(blocks, settings.heading_level, settings.min_words) {
        let mut start = section.into_start(learning_asset_id);
        // A kept start may hold this key from older text, so this one takes the next free number.
        if placed.keys.contains(&start.id.section_key)
            && let Some(text) = start.id.section_key.text()
            && let Some(key) = (0..=u32::MAX)
                .map(|occurrence| SectionKey::numbered(text, occurrence))
                .find(|key| !placed.keys.contains(key))
        {
            start.id.section_key = key;
        }
        placed.add(start);
    }
    let mut starts = placed.starts;
    starts.sort_by_key(|start| start.position);
    starts
}

/// The starts placed so far, each key and block taken once.
#[derive(Default)]
struct Placed {
    starts: Vec<RecallSectionStart>,
    keys: HashSet<SectionKey>,
    positions: BTreeSet<ReadingPosition>,
}

impl Placed {
    fn add(&mut self, start: RecallSectionStart) {
        if !self.keys.contains(&start.id.section_key) && self.positions.insert(start.position) {
            self.keys.insert(start.id.section_key.clone());
            self.starts.push(start);
        }
    }
}

/// Where the starts in the `edited` splits start now, given their `blocks`: each at a block with its key's
/// text, or else shifted as the start before it was (the `learning-asset` skill has the rules).
pub fn rematch(
    starts: Vec<RecallSectionStart>,
    edited: &[u32],
    blocks: &[LearningAssetBlock],
    protected: &HashSet<SectionKey>,
) -> Vec<RecallSectionStart> {
    let (mut result, mut moving): (Vec<_>, Vec<_>) = starts
        .into_iter()
        .partition(|start| !edited.contains(&start.position.split));
    moving.sort_by_key(|start| start.position);
    let texts: Vec<String> = blocks.iter().map(key_text).collect();
    let mut taken = vec![false; blocks.len()];
    let mut matched: Vec<Option<usize>> = vec![None; moving.len()];

    // Same-text starts are matched together, so deleting one doesn't hand its place to another.
    let mut groups: HashMap<&str, Vec<usize>> = HashMap::new();
    for (index, start) in moving.iter().enumerate() {
        if let Some(text) = start.id.section_key.text() {
            groups.entry(text).or_default().push(index);
        }
    }
    for (text, members) in groups {
        let candidates: Vec<usize> = (0..blocks.len()).filter(|&b| texts[b] == text).collect();
        let old: Vec<ReadingPosition> = members.iter().map(|&m| moving[m].position).collect();
        let new: Vec<ReadingPosition> = candidates.iter().map(|&b| blocks[b].position).collect();
        for (member, candidate) in align(&old, &new) {
            matched[members[member]] = Some(candidates[candidate]);
            taken[candidates[candidate]] = true;
        }
    }

    // The text before the first heading keeps its start while the asset still begins with text.
    for (index, start) in moving.iter().enumerate() {
        if start.id.section_key.is_beginning()
            && blocks.first().is_some_and(|first| {
                first.position == ReadingPosition::default() && !is_heading(first)
            })
            && !taken[0]
        {
            matched[index] = Some(0);
            taken[0] = true;
        }
    }

    for index in 0..moving.len() {
        if matched[index].is_some() {
            continue;
        }
        let start = &moving[index];
        let keep = protected.contains(&start.id.section_key);
        if start.id.section_key.is_beginning() && !keep {
            continue;
        }
        let split: Vec<usize> = (0..blocks.len())
            .filter(|&b| blocks[b].position.split == start.position.split)
            .collect();
        let Some(&last) = split.last() else {
            continue;
        };
        let shift = shift_near(&moving, &matched, blocks, index);
        let wanted = (split[0] as i64 + i64::from(start.position.block) + shift)
            .clamp(split[0] as i64, last as i64) as usize;
        let same_kind = start.id.section_key.is_paragraph() != is_heading(&blocks[wanted]);
        let found = if !taken[wanted] && (same_kind || keep) {
            Some(wanted)
        } else if keep {
            split
                .iter()
                .copied()
                .filter(|&b| !taken[b])
                .min_by_key(|&b| b.abs_diff(wanted))
        } else {
            None
        };
        if let Some(block) = found {
            matched[index] = Some(block);
            taken[block] = true;
        }
    }

    result.extend(
        moving
            .into_iter()
            .zip(matched)
            .filter_map(|(start, block)| {
                let block = block?;
                Some(RecallSectionStart {
                    id: start.id,
                    position: blocks[block].position,
                    heading: heading_of(&blocks[block..]),
                })
            }),
    );
    result.sort_by_key(|start| start.position);
    result
}

/// How far the nearest matched start in the same split moved, before the start or else after it.
fn shift_near(
    moving: &[RecallSectionStart],
    matched: &[Option<usize>],
    blocks: &[LearningAssetBlock],
    index: usize,
) -> i64 {
    let split = moving[index].position.split;
    let shift_of = |other: usize| {
        let block = matched[other]?;
        let (old, new) = (moving[other].position, blocks[block].position);
        (old.split == split && new.split == split)
            .then(|| i64::from(new.block) - i64::from(old.block))
    };
    (0..index)
        .rev()
        .find_map(shift_of)
        .or_else(|| (index + 1..moving.len()).find_map(shift_of))
        .unwrap_or(0)
}

/// Pairs `old` starts with same-text `new` blocks in order, matching as many as possible, as near as
/// possible; a tie goes to the later start, as text deleted above moves the blocks after it up.
fn align(old: &[ReadingPosition], new: &[ReadingPosition]) -> Vec<(usize, usize)> {
    let distance = |a: ReadingPosition, b: ReadingPosition| {
        if a.split == b.split {
            u64::from(a.block.abs_diff(b.block))
        } else {
            OTHER_SPLIT_COST * u64::from(a.split.abs_diff(b.split)) + u64::from(b.block)
        }
    };
    let (n, m) = (old.len(), new.len());
    // cost[i][j]: the least for the first `i` starts among the first `j` blocks.
    let mut cost = vec![vec![0u64; m + 1]; n + 1];
    for i in 1..=n {
        cost[i][0] = cost[i - 1][0] + UNMATCHED_COST;
        for j in 1..=m {
            cost[i][j] = (cost[i - 1][j - 1] + distance(old[i - 1], new[j - 1]))
                .min(cost[i][j - 1])
                .min(cost[i - 1][j] + UNMATCHED_COST);
        }
    }
    let mut pairs = Vec::new();
    let (mut i, mut j) = (n, m);
    while i > 0 && j > 0 {
        if cost[i][j] == cost[i - 1][j - 1] + distance(old[i - 1], new[j - 1]) {
            pairs.push((i - 1, j - 1));
            (i, j) = (i - 1, j - 1);
        } else if cost[i][j] == cost[i][j - 1] {
            j -= 1;
        } else {
            i -= 1;
        }
    }
    pairs
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::recall::value_objects::section_key::SectionKey;

    fn position(split: u32, block: u32) -> ReadingPosition {
        ReadingPosition { split, block }
    }

    fn start(key: &str, split: u32, block: u32) -> RecallSectionStart {
        RecallSectionStart {
            id: SectionId {
                learning_asset_id: Uuid::nil(),
                section_key: SectionKey::try_from(key.to_string()).unwrap(),
            },
            position: position(split, block),
            heading: String::new(),
        }
    }

    fn paragraph(split: u32, block: u32, text: &str) -> LearningAssetBlock {
        LearningAssetBlock {
            is_horizontal_rule: false,
            position: position(split, block),
            heading_level: None,
            text: text.to_string(),
        }
    }

    #[test]
    fn sections_from_starts_start_at_split_beginning_ends_previous_at_last_block_before() {
        // Arrange

        let starts = vec![start("#b#0", 1, 0), start("#start", 0, 0)];
        let block_counts = [(0, 3), (1, 2)];

        // Act

        let actual = sections_from_starts(starts, &block_counts);

        // Assert

        assert_eq!(
            vec![
                (position(0, 0), position(0, 2)),
                (position(1, 0), position(1, 1))
            ],
            actual
                .iter()
                .map(|section| (section.start, section.end))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn sections_from_starts_start_past_its_splits_blocks_drops_it() {
        // Arrange

        let starts = vec![start("#start", 0, 0), start("#b#0", 0, 5)];
        let block_counts = [(0, 3), (1, 2)];

        // Act

        let actual = sections_from_starts(starts, &block_counts);

        // Assert

        assert_eq!(
            vec![(position(0, 0), position(0, 2))],
            actual
                .iter()
                .map(|section| (section.start, section.end))
                .collect::<Vec<_>>()
        );
    }

    fn heading(split: u32, block: u32, text: &str) -> LearningAssetBlock {
        LearningAssetBlock {
            is_horizontal_rule: false,
            position: position(split, block),
            heading_level: Some(2),
            text: text.to_string(),
        }
    }

    fn placed(starts: &[RecallSectionStart]) -> Vec<(String, ReadingPosition)> {
        starts
            .iter()
            .map(|start| (start.id.section_key.to_string(), start.position))
            .collect()
    }

    fn keys(keys: &[&str]) -> HashSet<SectionKey> {
        keys.iter()
            .map(|key| SectionKey::try_from(key.to_string()).unwrap())
            .collect()
    }

    #[test]
    fn rematch_paragraph_inserted_above_moves_start_to_its_text() {
        // Arrange

        let starts = vec![start("#second part#0", 2, 1)];
        let blocks = [
            paragraph(2, 0, "First part"),
            paragraph(2, 1, "A new paragraph"),
            paragraph(2, 2, "Second part"),
        ];

        // Act

        let actual = rematch(starts, &[2], &blocks, &HashSet::new());

        // Assert

        assert_eq!(
            vec![("#second part#0".to_string(), position(2, 2))],
            placed(&actual)
        );
    }

    #[test]
    fn rematch_heading_renamed_keeps_start_on_it() {
        // Arrange

        let starts = vec![start("one#0", 0, 0), start("two#0", 0, 2)];
        let blocks = [
            heading(0, 0, "One"),
            paragraph(0, 1, "Text"),
            heading(0, 2, "Part two"),
            paragraph(0, 3, "Text"),
        ];

        // Act

        let actual = rematch(starts, &[0], &blocks, &HashSet::new());

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(0, 0)),
                ("two#0".to_string(), position(0, 2))
            ],
            placed(&actual)
        );
        assert_eq!("Part two", actual[1].heading);
    }

    #[test]
    fn rematch_section_deleted_drops_its_start() {
        // Arrange

        let starts = vec![
            start("one#0", 0, 0),
            start("two#0", 0, 2),
            start("three#0", 0, 4),
        ];
        let blocks = [
            heading(0, 0, "One"),
            paragraph(0, 1, "Text"),
            heading(0, 2, "Three"),
            paragraph(0, 3, "Text"),
        ];

        // Act

        let actual = rematch(starts, &[0], &blocks, &HashSet::new());

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(0, 0)),
                ("three#0".to_string(), position(0, 2))
            ],
            placed(&actual)
        );
    }

    #[test]
    fn rematch_recalled_section_deleted_keeps_its_start_nearby() {
        // Arrange

        let starts = vec![start("one#0", 0, 0), start("two#0", 0, 2)];
        let blocks = [heading(0, 0, "One"), paragraph(0, 1, "Text")];

        // Act

        let actual = rematch(starts, &[0], &blocks, &keys(&["two#0"]));

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(0, 0)),
                ("two#0".to_string(), position(0, 1))
            ],
            placed(&actual)
        );
    }

    #[test]
    fn rematch_intro_deleted_drops_beginning_and_keeps_first_heading_on_its_start() {
        // Arrange

        let starts = vec![start("#start", 0, 0), start("one#0", 0, 1)];
        let blocks = [heading(0, 0, "One"), paragraph(0, 1, "Text")];

        // Act

        let actual = rematch(starts, &[0], &blocks, &HashSet::new());

        // Assert

        assert_eq!(vec![("one#0".to_string(), position(0, 0))], placed(&actual));
    }

    #[test]
    fn rematch_first_of_same_named_sections_deleted_keeps_second_on_its_heading() {
        // Arrange

        let starts = vec![start("summary#0", 0, 1), start("summary#1", 0, 5)];
        let blocks = [
            paragraph(0, 0, "Intro"),
            paragraph(0, 1, "Text"),
            paragraph(0, 2, "Text"),
            heading(0, 3, "Summary"),
            paragraph(0, 4, "Text"),
        ];

        // Act

        let actual = rematch(starts, &[0], &blocks, &HashSet::new());

        // Assert

        assert_eq!(
            vec![("summary#1".to_string(), position(0, 3))],
            placed(&actual)
        );
    }

    #[test]
    fn rematch_heading_moved_to_other_edited_split_finds_it_there() {
        // Arrange

        let starts = vec![start("one#0", 2, 0), start("two#0", 2, 2)];
        let blocks = [
            heading(2, 0, "One"),
            paragraph(2, 1, "Text"),
            paragraph(3, 0, "Text"),
            heading(3, 1, "Two"),
        ];

        // Act

        let actual = rematch(starts, &[2, 3], &blocks, &HashSet::new());

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(2, 0)),
                ("two#0".to_string(), position(3, 1))
            ],
            placed(&actual)
        );
    }

    #[test]
    fn rematch_emptied_split_drops_its_starts() {
        // Arrange

        let starts = vec![start("#second part#0", 2, 1)];

        // Act

        let actual = rematch(starts, &[2], &[], &keys(&["#second part#0"]));

        // Assert

        assert!(actual.is_empty());
    }

    #[test]
    fn place_new_settings_keeps_recalled_start_where_it_is() {
        // Arrange

        let blocks = [
            heading(0, 0, "One"),
            paragraph(0, 1, &"word ".repeat(700)),
            heading(0, 2, "Renamed two"),
            paragraph(0, 3, "Short"),
        ];
        let current = vec![start("one#0", 0, 0), start("two#0", 0, 2)];
        let settings = RecallSectionSettings {
            heading_level: 2,
            min_words: 600,
        };

        // Act

        let actual = place(Uuid::nil(), &blocks, settings, current, &keys(&["two#0"]));

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(0, 0)),
                ("two#0".to_string(), position(0, 2))
            ],
            placed(&actual)
        );
    }

    #[test]
    fn place_fresh_key_taken_by_kept_start_numbers_it_next_free() {
        // Arrange

        let blocks = [
            heading(0, 0, "Summary"),
            paragraph(0, 1, &"word ".repeat(700)),
            heading(0, 2, "Other"),
            paragraph(0, 3, &"word ".repeat(700)),
        ];
        let current = vec![start("summary#0", 0, 2)];
        let settings = RecallSectionSettings {
            heading_level: 2,
            min_words: 600,
        };

        // Act

        let actual = place(
            Uuid::nil(),
            &blocks,
            settings,
            current,
            &keys(&["summary#0"]),
        );

        // Assert

        assert_eq!(
            vec![
                ("summary#1".to_string(), position(0, 0)),
                ("summary#0".to_string(), position(0, 2))
            ],
            placed(&actual)
        );
    }
}
