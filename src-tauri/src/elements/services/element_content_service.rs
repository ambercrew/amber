use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::dto::set_card_type_dto::SetCardTypeDto;
use crate::elements::dto::update_card_dto::UpdateCardDto;
use crate::elements::dto::update_extract_dto::UpdateExtractDto;
use crate::elements::dto::update_learning_asset_dto::UpdateLearningAssetDto;
use crate::elements::services::update_card_error::UpdateCardError;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::lexical_document::LexicalDocument;

/// The single write path for edited element content, so embedded images always become assets.
#[async_trait]
pub trait ElementContentService: Send + Sync {
    async fn update_learning_asset(
        &self,
        dto: UpdateLearningAssetDto,
    ) -> Result<(), RepositoryError>;
    async fn update_extract(&self, dto: UpdateExtractDto) -> Result<(), RepositoryError>;
    /// Saves what the card holds, of another type too, but never to or from an occlusion.
    async fn update_card(&self, dto: UpdateCardDto) -> Result<(), UpdateCardError>;
    /// Saves the card as a cloze of `text`, keeping the extra of one that was a cloze already.
    async fn update_cloze_text(
        &self,
        id: Uuid,
        text: LexicalDocument,
    ) -> Result<(), UpdateCardError>;
    /// Turns the card into another type, keeping all it holds and its review history; returns its content.
    async fn set_card_type(&self, dto: SetCardTypeDto) -> Result<CardContent, UpdateCardError>;
}
