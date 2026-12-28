use std::fmt::{self, Display};

use serde::Deserialize;

/// An AI app the user installed on this computer, which Amber runs as it is and leaves signing in to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LocalApp {
    ClaudeCode,
    Antigravity,
}

impl LocalApp {
    #[cfg(windows)]
    pub fn file_names(self) -> [&'static str; 2] {
        match self {
            Self::ClaudeCode => ["claude.exe", "claude.cmd"],
            Self::Antigravity => ["agy.exe", "agy.cmd"],
        }
    }

    #[cfg(not(windows))]
    pub fn file_names(self) -> [&'static str; 1] {
        match self {
            Self::ClaudeCode => ["claude"],
            Self::Antigravity => ["agy"],
        }
    }
}

impl Display for LocalApp {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::ClaudeCode => "Claude Code",
            Self::Antigravity => "Antigravity",
        })
    }
}
