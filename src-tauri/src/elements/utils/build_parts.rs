use crate::elements::value_objects::learning_asset_joined_part::LearningAssetJoinedPart;
use crate::elements::value_objects::learning_asset_part::LearningAssetPart;
use crate::elements::value_objects::learning_asset_part_settings::LearningAssetPartSettings;
use crate::elements::value_objects::learning_asset_part_start::LearningAssetPartStart;
use crate::elements::value_objects::reading_position::ReadingPosition;

const DEFAULT_MIN_WORDS: u32 = 100;
const UNTITLED: &str = "Untitled";

/// The heading levels among `starts`, highest first.
pub fn heading_levels(starts: &[LearningAssetPartStart]) -> Vec<u8> {
    let mut levels: Vec<u8> = starts
        .iter()
        .filter_map(|start| start.heading_level)
        .collect();
    levels.sort_unstable();
    levels.dedup();
    levels
}

/// Splits at the highest headings there are several of, so not at a lone title, else at horizontal rules.
pub fn default_settings(starts: &[LearningAssetPartStart]) -> LearningAssetPartSettings {
    let heading_level = heading_levels(starts).into_iter().find(|&level| {
        starts
            .iter()
            .filter(|start| is_heading_within(start, level))
            .count()
            > 1
    });
    LearningAssetPartSettings {
        heading_level,
        at_horizontal_rules: heading_level.is_none(),
        min_words: DEFAULT_MIN_WORDS,
    }
}

/// The parts `settings` gives, in order, with those starting at a `joined` position added to the one above.
pub fn build_parts(
    starts: &[LearningAssetPartStart],
    settings: LearningAssetPartSettings,
    joined: &[ReadingPosition],
) -> Vec<LearningAssetPart> {
    let mut parts: Vec<LearningAssetPart> = Vec::new();
    for part in join_short(divide(starts, settings), settings.min_words) {
        match parts.last_mut() {
            Some(above) if joined.contains(&part.start) => {
                above.word_count += part.word_count;
                above.end = part.end;
                above.joined.push(joined_part(part, true));
            }
            _ => parts.push(part),
        }
    }
    for (index, part) in parts.iter_mut().enumerate() {
        if part.title.is_empty() {
            part.title = format!("Part {}", index + 1);
        }
    }
    parts
}

fn is_heading_within(start: &LearningAssetPartStart, level: u8) -> bool {
    start.heading_level.is_some_and(|found| found <= level)
}

fn divide(
    starts: &[LearningAssetPartStart],
    settings: LearningAssetPartSettings,
) -> Vec<LearningAssetPart> {
    let mut parts: Vec<LearningAssetPart> = Vec::new();
    for start in starts {
        let starts_part = settings
            .heading_level
            .is_some_and(|level| is_heading_within(start, level))
            || (settings.at_horizontal_rules && start.after_horizontal_rule);
        if let Some(above) = parts.last_mut() {
            if !starts_part {
                above.word_count += start.word_count;
                continue;
            }
            above.end = Some(start.position);
        }
        parts.push(LearningAssetPart {
            title: start.title.clone(),
            word_count: start.word_count,
            start: start.position,
            end: None,
            joined: Vec::new(),
        });
    }
    parts
}

/// Joins each short part with the next, and a short last one with the one before.
fn join_short(parts: Vec<LearningAssetPart>, min_words: u32) -> Vec<LearningAssetPart> {
    let mut groups: Vec<Vec<LearningAssetPart>> = Vec::new();
    let mut short: Vec<LearningAssetPart> = Vec::new();
    for part in parts {
        short.push(part);
        if word_count(&short) >= min_words {
            groups.push(std::mem::take(&mut short));
        }
    }
    match groups.last_mut() {
        Some(last) => last.append(&mut short),
        None => groups.push(short),
    }
    groups.into_iter().filter_map(join_group).collect()
}

fn word_count(parts: &[LearningAssetPart]) -> u32 {
    parts.iter().map(|part| part.word_count).sum()
}

/// Consecutive parts as one, named after the longest (the first of several).
fn join_group(mut group: Vec<LearningAssetPart>) -> Option<LearningAssetPart> {
    let (start, end) = (group.first()?.start, group.last()?.end);
    let words = word_count(&group);
    let longest = (0..group.len())
        .rev()
        .max_by_key(|&index| group[index].word_count)?;
    let named_after = group.remove(longest);
    Some(LearningAssetPart {
        title: named_after.title,
        word_count: words,
        start,
        end,
        joined: group
            .into_iter()
            .map(|part| joined_part(part, false))
            .collect(),
    })
}

fn joined_part(part: LearningAssetPart, by_hand: bool) -> LearningAssetJoinedPart {
    LearningAssetJoinedPart {
        title: if part.title.is_empty() {
            UNTITLED.to_string()
        } else {
            part.title
        },
        word_count: part.word_count,
        start: part.start,
        by_hand,
        joined: part.joined,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(block: u32) -> ReadingPosition {
        ReadingPosition { split: 0, block }
    }

    fn start(
        block: u32,
        title: &str,
        heading_level: Option<u8>,
        word_count: u32,
    ) -> LearningAssetPartStart {
        LearningAssetPartStart {
            position: at(block),
            heading_level,
            after_horizontal_rule: false,
            title: title.to_string(),
            word_count,
        }
    }

    fn book() -> Vec<LearningAssetPartStart> {
        vec![
            start(0, "Book", Some(1), 10),
            start(2, "One", Some(2), 200),
            start(4, "Detail", Some(3), 50),
            start(6, "Two", Some(2), 300),
            start(8, "End", Some(2), 5),
        ]
    }

    fn summary(parts: &[LearningAssetPart]) -> Vec<(&str, u32, Option<u32>)> {
        parts
            .iter()
            .map(|part| {
                (
                    part.title.as_str(),
                    part.word_count,
                    part.end.map(|end| end.block),
                )
            })
            .collect()
    }

    #[test]
    fn default_settings_lone_title_splits_at_the_level_below() {
        // Arrange & Act

        let actual = default_settings(&book());

        // Assert

        assert_eq!(
            (Some(2), false),
            (actual.heading_level, actual.at_horizontal_rules)
        );
    }

    #[test]
    fn build_parts_no_headings_splits_at_horizontal_rules() {
        // Arrange

        let after_rule = LearningAssetPartStart {
            after_horizontal_rule: true,
            ..start(3, "", None, 150)
        };
        let starts = [start(0, "First", None, 150), after_rule];

        // Act

        let actual = build_parts(&starts, default_settings(&starts), &[]);

        // Assert

        assert_eq!(
            vec![("First", 150, Some(3)), ("Part 2", 150, None)],
            summary(&actual)
        );
    }

    #[test]
    fn build_parts_short_parts_joins_them_named_after_the_longest() {
        // Arrange

        let starts = book();

        // Act

        let actual = build_parts(&starts, default_settings(&starts), &[]);

        // Assert

        assert_eq!(
            vec![("One", 260, Some(6)), ("Two", 305, None)],
            summary(&actual)
        );
    }

    #[test]
    fn build_parts_joined_by_hand_keeps_the_title_above() {
        // Arrange

        let starts = book();
        let settings = LearningAssetPartSettings {
            min_words: 0,
            ..default_settings(&starts)
        };

        // Act

        let actual = build_parts(&starts, settings, &[at(6), at(8)]);

        // Assert

        assert_eq!(
            vec![("Book", 10, Some(2)), ("One", 555, None)],
            summary(&actual)
        );
    }

    #[test]
    fn build_parts_short_and_hand_joins_lists_what_was_joined() {
        // Arrange

        let starts = book();

        // Act

        let actual = build_parts(&starts, default_settings(&starts), &[at(6)]);

        // Assert

        let end = LearningAssetJoinedPart {
            title: "End".into(),
            word_count: 5,
            start: at(8),
            by_hand: false,
            joined: Vec::new(),
        };
        let book = LearningAssetJoinedPart {
            title: "Book".into(),
            word_count: 10,
            start: at(0),
            ..end.clone()
        };
        let two = LearningAssetJoinedPart {
            title: "Two".into(),
            word_count: 305,
            start: at(6),
            by_hand: true,
            joined: vec![end],
        };
        assert_eq!(vec![("One", 565, None)], summary(&actual));
        assert_eq!(vec![book, two], actual[0].joined);
    }
}
