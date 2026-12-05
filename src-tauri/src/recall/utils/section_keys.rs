use std::collections::HashMap;

use crate::recall::value_objects::section_key::SectionKey;

/// How many opening words of a paragraph key a section starting at it.
const KEY_WORDS: usize = 8;

/// Makes the keys of an asset's sections in document order, numbering those that start with the same text.
#[derive(Default)]
pub struct SectionKeys {
    occurrences: HashMap<String, u32>,
}

impl SectionKeys {
    /// `forgetting curve#0`: the heading's text, lowercased, with its spaces collapsed.
    pub fn heading(&mut self, text: &str) -> SectionKey {
        self.next(Self::heading_text(text))
    }

    /// `#in 1885 hermann ebbinghaus#0`: few enough words that a typo fixed further on keeps the key.
    pub fn paragraph(&mut self, text: &str) -> SectionKey {
        self.next(Self::paragraph_text(text))
    }

    /// A heading key's text, before its occurrence. A leading `#` (as in Markdown's "#1 Rule") is
    /// dropped, as only a paragraph's key starts with one; a heading of `#`s alone is "untitled".
    pub fn heading_text(text: &str) -> String {
        let text = text
            .trim_start()
            .trim_start_matches('#')
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase();
        if text.is_empty() {
            "untitled".to_string()
        } else {
            text
        }
    }

    /// A paragraph key's text, before its occurrence.
    pub fn paragraph_text(text: &str) -> String {
        let words = text.split_whitespace().take(KEY_WORDS).collect::<Vec<_>>();
        format!("#{}", words.join(" ").to_lowercase())
    }

    fn next(&mut self, text: String) -> SectionKey {
        let occurrence = self.occurrences.entry(text.clone()).or_insert(0);
        let key = SectionKey::numbered(&text, *occurrence);
        *occurrence += 1;
        key
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heading_repeated_text_numbers_each_occurrence() {
        // Arrange

        let mut keys = SectionKeys::default();

        // Act

        let actual = [
            keys.heading("  The  Forgetting Curve"),
            keys.heading("the forgetting curve"),
        ];

        // Assert

        assert_eq!(
            ["the forgetting curve#0", "the forgetting curve#1"],
            actual.each_ref().map(SectionKey::as_str)
        );
    }

    #[test]
    fn paragraph_long_text_keys_by_its_first_eight_words() {
        // Arrange

        let mut keys = SectionKeys::default();

        // Act

        let actual = keys
            .paragraph("In 1885 Hermann Ebbinghaus published a study of memory and forgetting.");

        // Assert

        assert_eq!(
            "#in 1885 hermann ebbinghaus published a study of#0",
            actual.as_str()
        );
    }

    #[test]
    fn heading_text_starting_with_hash_keys_it_as_a_heading() {
        // Arrange

        let mut keys = SectionKeys::default();

        // Act

        let actual = [keys.heading("#1 Rule"), keys.heading("###")];

        // Assert

        assert_eq!(
            ["1 rule#0", "untitled#0"],
            actual.each_ref().map(SectionKey::as_str)
        );
        assert!(actual.iter().all(|key| !key.is_paragraph()));
    }
}
