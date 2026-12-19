use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

use crate::elements::dto::tag_dto::TagResponseDto;
use crate::elements::entities::card::Card;
use crate::elements::entities::extract::Extract;
use crate::elements::entities::folder::Folder;
use crate::elements::entities::learning_asset::LearningAsset;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::learning_asset_type::LearningAssetType;
use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::elements::value_objects::meta::Meta;
use crate::elements::value_objects::name_source::NameSource;
use crate::elements::value_objects::reading_position::ReadingPosition;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaResponseDto {
    pub element_id: ElementId,
    pub name: String,
    pub name_source: NameSource,
    pub parent: Option<ElementId>,
    pub position: String,
    pub tags: Vec<TagResponseDto>,
    pub created_at: DateTime<Utc>,
    pub modified_at: DateTime<Utc>,
    pub bibliographical_source_id: Option<Uuid>,
    pub derived_from: Option<ElementId>,
}

impl From<Meta> for MetaResponseDto {
    fn from(meta: Meta) -> Self {
        MetaResponseDto {
            element_id: meta.element_id,
            name: meta.name,
            name_source: meta.name_source,
            parent: meta.parent,
            position: meta.position.to_string(),
            tags: Vec::new(),
            created_at: meta.created_at,
            modified_at: meta.modified_at,
            bibliographical_source_id: meta.bibliographical_source_id,
            derived_from: meta.derived_from,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderResponseDto {
    pub meta: MetaResponseDto,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningAssetResponseDto {
    pub meta: MetaResponseDto,
    pub r#type: LearningAssetType,
    /// Where the user last read up to. The split index and per-split content are
    /// fetched separately (lazily) rather than inlined here.
    pub read_point: ReadingPosition,
    pub interval_multiplier: f32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractResponseDto {
    pub meta: MetaResponseDto,
    pub content: LexicalDocument,
    pub interval_multiplier: f32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardResponseDto {
    pub meta: MetaResponseDto,
    pub content: CardContent,
}

#[derive(Serialize)]
#[serde(tag = "type", content = "data", rename_all = "camelCase")]
pub enum AnyElementDto {
    Folder(FolderResponseDto),
    LearningAsset(LearningAssetResponseDto),
    Extract(ExtractResponseDto),
    Card(CardResponseDto),
}

impl AnyElementDto {
    pub fn meta_mut(&mut self) -> &mut MetaResponseDto {
        match self {
            AnyElementDto::Folder(d) => &mut d.meta,
            AnyElementDto::LearningAsset(d) => &mut d.meta,
            AnyElementDto::Extract(d) => &mut d.meta,
            AnyElementDto::Card(d) => &mut d.meta,
        }
    }
}

impl From<Folder> for AnyElementDto {
    fn from(folder: Folder) -> Self {
        AnyElementDto::Folder(FolderResponseDto {
            meta: folder.meta.into(),
        })
    }
}

impl From<LearningAsset> for AnyElementDto {
    fn from(learning_asset: LearningAsset) -> Self {
        // Split content is loaded lazily via the split index / split content
        // commands, so only the learning asset's position and metadata are returned here.
        AnyElementDto::LearningAsset(LearningAssetResponseDto {
            meta: learning_asset.meta.into(),
            r#type: learning_asset.r#type,
            read_point: learning_asset.read_point,
            interval_multiplier: learning_asset.interval_multiplier,
        })
    }
}

impl From<Extract> for AnyElementDto {
    fn from(extract: Extract) -> Self {
        AnyElementDto::Extract(ExtractResponseDto {
            meta: extract.meta.into(),
            content: extract.content,
            interval_multiplier: extract.interval_multiplier,
        })
    }
}

impl From<Card> for AnyElementDto {
    fn from(card: Card) -> Self {
        AnyElementDto::Card(CardResponseDto {
            meta: card.meta.into(),
            content: card.content,
        })
    }
}
