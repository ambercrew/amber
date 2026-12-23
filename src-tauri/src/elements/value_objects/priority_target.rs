use serde::Deserialize;

/// A place in the priority queue as the user picks it.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PriorityTarget {
    Position { position: i64 },
    Percentile { percentile: f64 },
}
