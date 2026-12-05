use serde::{Deserialize, Serialize};

/// Whether a checkpoint is shown in full, collapsed to one line, or not at all.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RecallCheckpointStatus {
    #[default]
    Shown,
    Skipped,
    Removed,
}

impl RecallCheckpointStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            RecallCheckpointStatus::Shown => "shown",
            RecallCheckpointStatus::Skipped => "skipped",
            RecallCheckpointStatus::Removed => "removed",
        }
    }
}

impl From<&str> for RecallCheckpointStatus {
    fn from(value: &str) -> Self {
        match value {
            "skipped" => RecallCheckpointStatus::Skipped,
            "removed" => RecallCheckpointStatus::Removed,
            _ => RecallCheckpointStatus::Shown,
        }
    }
}
