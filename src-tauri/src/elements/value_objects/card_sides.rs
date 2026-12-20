use crate::elements::value_objects::lexical_document::LexicalDocument;

/// A card's question and answer, which any type can be read as.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CardSides {
    pub front: LexicalDocument,
    pub back: LexicalDocument,
}
