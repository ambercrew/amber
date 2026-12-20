use std::ops::RangeInclusive;

use serde_json::Value;

use super::top_level_blocks::top_level_blocks;

/// The top-level blocks at `range` of a serialized Lexical state, as they're stored; none past its end.
pub(super) fn blocks_in_range(content: &str, range: RangeInclusive<u32>) -> Vec<Value> {
    top_level_blocks::<Value>(content)
        .unwrap_or_default()
        .into_iter()
        .zip(0u32..)
        .filter(|(_, index)| range.contains(index))
        .map(|(block, _)| block)
        .collect()
}
