use crate::elements::value_objects::lexical_document::LexicalDocument;

/// One chunk of a learning asset's content, reviewed on its own (an unsplit asset has one, `seq = 0`).
/// Content is only set through `new`, so `block_count` can't drift from it.
#[derive(Debug, Clone, PartialEq)]
pub struct LearningAssetSplit {
    pub seq: u32,
    content: LexicalDocument,
    block_count: u32,
}

impl LearningAssetSplit {
    pub fn new(seq: u32, content: LexicalDocument) -> Self {
        let block_count = content.top_level_block_count();
        Self {
            seq,
            content,
            block_count,
        }
    }

    pub fn content(&self) -> &LexicalDocument {
        &self.content
    }

    /// Top-level blocks in `content`, kept in step with it.
    pub fn block_count(&self) -> u32 {
        self.block_count
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_lexical_content_counts_top_level_blocks() {
        // Arrange

        let content = r#"{"root":{"children":[{"type":"paragraph","children":[]},{"type":"paragraph","children":[]}]}}"#;

        // Act

        let actual = LearningAssetSplit::new(0, content.into());

        // Assert

        assert_eq!(2, actual.block_count());
        assert_eq!(content, actual.content().as_str());
    }
}
