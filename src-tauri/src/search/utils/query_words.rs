use std::collections::HashSet;

/// The most words looked for, as each is a search of its own.
const MAX_QUERY_WORDS: usize = 8;
/// Shorter words, like "of", are in nearly every text or needlessly rule one out.
const MIN_WORD_CHARS: usize = 3;

/// A query's distinct words without the punctuation around them, leaving out short ones when it has others.
pub fn query_words(query: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    let words: Vec<String> = query
        .split_whitespace()
        .map(|word| {
            word.trim_matches(|c: char| !c.is_alphanumeric())
                .to_lowercase()
        })
        .filter(|word| !word.is_empty() && seen.insert(word.clone()))
        .collect();
    let is_long = |word: &String| word.chars().count() >= MIN_WORD_CHARS;
    let has_long = words.iter().any(is_long);
    words
        .into_iter()
        .filter(|word| !has_long || is_long(word))
        .take(MAX_QUERY_WORDS)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_words_short_repeated_or_punctuated_words_cleaned_up() {
        // Arrange

        let queries = ["Transport of the \"cell\", Cell", "a b", " ?! "];

        // Act

        let actual = queries.map(query_words);

        // Assert

        assert_eq!(
            [
                vec!["transport", "the", "cell"],
                vec!["a", "b"],
                Vec::<&str>::new()
            ],
            actual
        );
    }
}
