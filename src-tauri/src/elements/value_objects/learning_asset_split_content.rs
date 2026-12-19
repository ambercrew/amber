use crate::elements::value_objects::lexical_document::LexicalDocument;

/// A split's serialized Lexical content with its `seq`, for reading what's in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningAssetSplitContent {
    pub seq: u32,
    pub content: LexicalDocument,
}
