use async_trait::async_trait;

use crate::common::repository_error::RepositoryError;
use crate::elements::dto::set_card_type_dto::SetCardTypeDto;
use crate::elements::dto::update_card_dto::UpdateCardDto;
use crate::elements::dto::update_extract_dto::UpdateExtractDto;
use crate::elements::dto::update_learning_asset_dto::UpdateLearningAssetDto;
use crate::elements::services::update_card_error::UpdateCardError;
use crate::elements::value_objects::card_content::CardContent;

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
    /// Turns the card into another type, keeping all it holds and its review history; returns its content.
    async fn set_card_type(&self, dto: SetCardTypeDto) -> Result<CardContent, UpdateCardError>;
}
