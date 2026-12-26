use serde::Deserialize;

/// How a bulk priority change moves the selected elements.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PriorityChange {
    /// Spaced evenly between two percentiles.
    Range {
        from: f64,
        to: f64,
        order: PriorityOrder,
    },
    /// Closer to the front by a share of each one's distance to it, keeping their order.
    Raise { percent: f64 },
    /// Further from the front by a share of each one's distance to it, keeping their order.
    Lower { percent: f64 },
}

/// The order elements take within a range.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PriorityOrder {
    CurrentPriority,
    /// As the element ids were passed.
    Given,
}
