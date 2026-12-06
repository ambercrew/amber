use serde::{Deserialize, Serialize};

/// When a learning asset or an extract comes back into the queue; a profile keeps one for each.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingSchedule {
    /// Copied onto each element when it's created, so editing it only affects new ones.
    pub initial_interval_multiplier: f32,
    /// Days added to "today" for the first due date: at creation and for the first pass.
    pub initial_interval_days: f32,
    /// Floor on every computed interval.
    pub min_interval_days: f32,
}

// The frontend's `profileFormValues.ts` mirrors these.
impl ReadingSchedule {
    /// A new learning asset comes up the day it's added.
    pub const LEARNING_ASSET_DEFAULT: ReadingSchedule = ReadingSchedule {
        initial_interval_multiplier: 1.2,
        initial_interval_days: 0.0,
        min_interval_days: 1.0,
    };

    pub const EXTRACT_DEFAULT: ReadingSchedule = ReadingSchedule {
        initial_interval_multiplier: 1.2,
        initial_interval_days: 1.0,
        min_interval_days: 1.0,
    };
}
