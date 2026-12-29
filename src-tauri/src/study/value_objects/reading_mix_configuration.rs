use std::num::NonZeroU32;

use serde::{Deserialize, Serialize};

pub const READING_MIX_CONFIGURATION_NAME: &str = "READING_MIX";

/// How the due queue spreads learning assets and extracts among its cards.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReadingMixConfiguration {
    /// One learning asset or extract follows this many cards; `None` leaves both where their priority puts them.
    pub cards_per_reading: Option<NonZeroU32>,
}
