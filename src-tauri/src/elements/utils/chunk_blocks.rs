use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;

// Keep in step with `splitContent.ts`, which cuts an import into splits the same way.
const MAX_BLOCKS: usize = 200;
const HEADING_LOOKAHEAD: usize = 50;
const MAX_HEADING_LEVEL: u8 = 3;

/// Cuts blocks into runs short enough for one learning asset split each, before a heading when one is near.
pub fn chunk_blocks(mut blocks: &[LearningAssetBlock]) -> Vec<&[LearningAssetBlock]> {
    let target = MAX_BLOCKS - HEADING_LOOKAHEAD;
    let mut chunks = Vec::new();
    while blocks.len() > target {
        let window_end = blocks.len().min(MAX_BLOCKS);
        let end = (target..window_end)
            .find(|&index| {
                blocks[index]
                    .heading_level
                    .is_some_and(|level| level <= MAX_HEADING_LEVEL)
            })
            .unwrap_or(window_end);
        let (chunk, rest) = blocks.split_at(end);
        chunks.push(chunk);
        blocks = rest;
    }
    if !blocks.is_empty() {
        chunks.push(blocks);
    }
    chunks
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::elements::value_objects::reading_position::ReadingPosition;

    fn paragraphs(count: u32) -> Vec<LearningAssetBlock> {
        (0..count)
            .map(|block| LearningAssetBlock {
                position: ReadingPosition { split: 0, block },
                is_horizontal_rule: false,
                heading_level: None,
                text: String::new(),
            })
            .collect()
    }

    #[test]
    fn chunk_blocks_long_content_cuts_at_a_near_heading_or_the_limit() {
        // Arrange

        let mut blocks = paragraphs(500);
        blocks[170].heading_level = Some(2);

        // Act

        let actual: Vec<usize> = chunk_blocks(&blocks)
            .iter()
            .map(|chunk| chunk.len())
            .collect();

        // Assert

        assert_eq!(vec![170, 200, 130], actual);
    }

    #[test]
    fn chunk_blocks_short_content_returns_one_chunk() {
        // Arrange

        let blocks = paragraphs(3);

        // Act

        let actual = chunk_blocks(&blocks);

        // Assert

        assert_eq!(vec![&blocks[..]], actual);
    }
}
