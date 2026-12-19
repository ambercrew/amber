use serde::Deserialize;
use uuid::Uuid;

use crate::elements::value_objects::card_type::CardType;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetCardTypeDto {
    pub id: Uuid,
    pub r#type: CardType,
}
