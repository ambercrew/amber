use serde::Deserialize;
use uuid::Uuid;

use crate::elements::value_objects::card_content::CardContent;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCardDto {
    pub id: Uuid,
    pub content: CardContent,
}
