use crate::elements::value_objects::lexical_document::LexicalDocument;
use serde::Deserialize;
use uuid::Uuid;

use super::create_meta_dto::CreateMetaDto;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateExtractDto {
    pub id: Uuid,
    pub meta: CreateMetaDto,
    pub content: LexicalDocument,
    /// The PDF regions a capture was taken from, added to its parent PDF's highlights.
    #[serde(default)]
    pub pdf_regions: Vec<serde_json::Value>,
}
