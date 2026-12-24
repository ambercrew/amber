use crate::ai_integration::services::element_reader::{BlockOffset, MAX_READ_CHARS};

/// The blocks read so far, up to `MAX_READ_CHARS`.
pub struct TextPage {
    pub text: String,
    /// Where the next page starts.
    pub next: BlockOffset,
    length: usize,
}

impl TextPage {
    pub fn starting_at(start: BlockOffset) -> Self {
        Self {
            text: String::new(),
            next: start,
            length: 0,
        }
    }

    /// Adds the block `next` is in, returning whether there may be room for another. Only the first is ever cut.
    pub fn push(&mut self, block: &str) -> bool {
        let rest = &block[byte_index(block, self.next.offset as usize)..];
        let length = rest.chars().count();
        if self.length > 0 && self.length + length > MAX_READ_CHARS {
            return false;
        }
        let shown = start_of(rest);
        if !shown.trim().is_empty() {
            if !self.text.is_empty() {
                self.text.push_str("\n\n");
            }
            self.text.push_str(shown);
        }
        self.length += length;
        if shown.len() < rest.len() {
            self.next.offset += shown.chars().count() as u32;
            return false;
        }
        self.next = BlockOffset {
            block: self.next.block + 1,
            offset: 0,
        };
        true
    }
}

/// The byte index of the character `index`, or the end.
fn byte_index(text: &str, index: usize) -> usize {
    text.char_indices()
        .nth(index)
        .map_or(text.len(), |(at, _)| at)
}

/// At most the first `MAX_READ_CHARS` of `text`, cut after a line if one ends in their second half, to keep list
/// items and table rows whole.
fn start_of(text: &str) -> &str {
    let start = &text[..byte_index(text, MAX_READ_CHARS)];
    match start.rfind('\n') {
        Some(at) if start.len() < text.len() && at >= start.len() / 2 => &start[..=at],
        _ => start,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn push_block_too_long_continued_after_its_last_whole_line() {
        // Arrange

        let line = format!("{}\n", "é".repeat(MAX_READ_CHARS / 2));
        let block = line.repeat(3);
        let start = BlockOffset {
            block: 4,
            offset: 0,
        };
        let mut first = TextPage::starting_at(start);

        // Act

        let has_room = first.push(&block);
        let mut second = TextPage::starting_at(first.next);
        second.push(&block);

        // Assert

        assert!(!has_room);
        let offset = line.chars().count() as u32;
        assert_eq!(
            (&line, BlockOffset { block: 4, offset }),
            (&first.text, first.next)
        );
        // Both of the lines left don't fit together either.
        let offset = offset * 2;
        assert_eq!(
            (&line, BlockOffset { block: 4, offset }),
            (&second.text, second.next)
        );
    }
}
