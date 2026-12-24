use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::entities::card::Card;
use crate::elements::value_objects::card_content::CardContent;

#[async_trait]
pub trait CardRepository: Send + Sync {
    async fn get_all(&self) -> Result<Vec<Card>, RepositoryError>;
    async fn get_by_id(&self, id: Uuid) -> Result<Card, RepositoryError>;
    /// The newest live cards anywhere under an element but image occlusions, at most `limit`, newest first.
    async fn get_newest_text_cards_under(
        &self,
        ancestor_id: Uuid,
        limit: u32,
    ) -> Result<Vec<Card>, RepositoryError>;
    async fn create(&self, card: Card) -> Result<(), RepositoryError>;
    /// Saves what the card holds, its type included.
    async fn update_content(&self, id: Uuid, content: &CardContent) -> Result<(), RepositoryError>;
    /// Gives the cards saved as two sides their content, without counting it as an edit.
    async fn convert_cards_without_content(&self) -> Result<(), RepositoryError>;
    /// When the card's content was last saved; `None` if not since it was created.
    async fn get_content_modified_at(
        &self,
        id: Uuid,
    ) -> Result<Option<DateTime<Utc>>, RepositoryError>;
}
