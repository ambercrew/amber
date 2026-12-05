use std::fmt;

use serde::{Deserialize, Serialize};
use thiserror::Error;

const BEGINNING: &str = "#start";

/// Identifies a section across edits elsewhere in its learning asset, by the text it starts with and
/// how many sections before it start with the same text. Saved, so its format must never change.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct SectionKey(String);

#[derive(Debug, Error)]
#[error("Not a recall section key: {0}")]
pub struct InvalidSectionKey(String);

impl SectionKey {
    /// The text before the first heading.
    pub fn beginning() -> Self {
        Self(BEGINNING.to_string())
    }

    /// The `occurrence`th section starting with `text` (a heading's, or `#` and a paragraph's opening).
    pub fn numbered(text: &str, occurrence: u32) -> Self {
        Self(format!("{text}#{occurrence}"))
    }

    pub fn is_beginning(&self) -> bool {
        self.0 == BEGINNING
    }

    /// Whether the section starts at a paragraph rather than a heading (`SectionKeys::paragraph`).
    pub fn is_paragraph(&self) -> bool {
        self.text().is_some_and(|text| text.starts_with('#'))
    }

    /// The text the section starts with, without its occurrence; `None` for the beginning.
    pub fn text(&self) -> Option<&str> {
        if self.is_beginning() {
            return None;
        }
        self.0.rsplit_once('#').map(|(text, _)| text)
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for SectionKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl From<SectionKey> for String {
    fn from(key: SectionKey) -> Self {
        key.0
    }
}

/// Accepts `#start` or `<text>#<occurrence>`; it can't tell whether `find_sections` made it.
impl TryFrom<String> for SectionKey {
    type Error = InvalidSectionKey;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        let well_formed = value == BEGINNING
            || value.rsplit_once('#').is_some_and(|(text, occurrence)| {
                !text.is_empty()
                    && !occurrence.is_empty()
                    && occurrence.bytes().all(|byte| byte.is_ascii_digit())
            });
        if well_formed {
            Ok(Self(value))
        } else {
            Err(InvalidSectionKey(value))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn try_from_saved_key_accepts_it() {
        // Arrange

        let saved = ["#start", "intro#0", "#in 1885 hermann#12"];

        // Act

        let actual = saved.map(|key| SectionKey::try_from(key.to_string()).is_ok());

        // Assert

        assert_eq!([true, true, true], actual);
    }

    #[test]
    fn try_from_text_without_occurrence_refuses_it() {
        // Arrange

        let malformed = ["", "intro", "intro#", "#3", "intro#x"];

        // Act

        let actual = malformed.map(|key| SectionKey::try_from(key.to_string()).is_ok());

        // Assert

        assert_eq!([false, false, false, false, false], actual);
    }
}
