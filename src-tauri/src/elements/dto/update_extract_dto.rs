use crate::elements::value_objects::lexical_document::LexicalDocument;
use serde::Deserialize;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateExtractDto {
    pub id: Uuid,
    pub content: LexicalDocument,
}
