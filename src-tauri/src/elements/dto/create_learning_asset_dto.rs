use serde::Deserialize;
use uuid::Uuid;

use super::create_meta_dto::CreateMetaDto;
use crate::elements::value_objects::learning_asset_type::LearningAssetType;
use crate::elements::value_objects::lexical_document::LexicalDocument;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLearningAssetDto {
    pub id: Uuid,
    pub meta: CreateMetaDto,
    pub r#type: LearningAssetType,
    pub splits: Vec<LexicalDocument>,
    pub initial_priority_position: Option<i64>,
    #[serde(default)]
    pub pdf_bytes_base64: Option<String>,
    #[serde(default)]
    pub pdf_page_count: Option<u32>,
    /// The learning asset's tags; `None` copies the parent's.
    #[serde(default)]
    pub tags: Option<Vec<String>>,
}
