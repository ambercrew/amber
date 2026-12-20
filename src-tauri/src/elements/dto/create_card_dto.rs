use serde::Deserialize;
use uuid::Uuid;

use super::create_meta_dto::CreateMetaDto;
use crate::elements::value_objects::card_content::CardContent;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCardDto {
    pub id: Uuid,
    pub meta: CreateMetaDto,
    pub content: CardContent,
}
