//! What the tools creating and rewriting cards share.

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

use crate::ai_integration::tools::approval_field::approval_field;
use crate::ai_integration::tools::element_reference::element_reference;
use crate::common::services::lexical_json_converter::{
    LexicalJsonConverter, LexicalJsonConverterError,
};
use crate::elements::dto::create_card_dto::CreateCardDto;
use crate::elements::dto::create_meta_dto::CreateMetaDto;
use crate::elements::services::element_creation_service::{
    ElementCreationError, ElementCreationService,
};
use crate::elements::services::update_card_error::UpdateCardError;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::origin::Origin;

/// What the model and the approval card learn about the card created or rewritten.
#[derive(Deserialize, Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardOutput {
    pub card_id: Uuid,
}

#[derive(Error, Debug)]
pub enum CardToolError {
    #[error("The chat has no open card")]
    NoCard,
    #[error(
        "The text must wrap each part to hide, one at least, in {{{{ and }}}}: around inline code or an equation, never inside one, and within one paragraph, list item or code block"
    )]
    InvalidCloze,
    #[error("Failed to create the card")]
    Creation(#[from] ElementCreationError),
    #[error("Failed to update the card")]
    Update(#[from] UpdateCardError),
    #[error("Failed to convert the card content")]
    Conversion(#[from] LexicalJsonConverterError),
}

/// Creates cards under `parent`, shared by `create_card` and `create_cloze_card`.
#[derive(Clone)]
pub(in crate::ai_integration) struct CardCreator {
    element_creation_service: Arc<dyn ElementCreationService>,
    lexical_json_converter: Arc<dyn LexicalJsonConverter>,
    parent: Option<ElementId>,
}

impl CardCreator {
    pub(in crate::ai_integration) fn new(
        element_creation_service: Arc<dyn ElementCreationService>,
        lexical_json_converter: Arc<dyn LexicalJsonConverter>,
        parent: Option<ElementId>,
    ) -> Self {
        Self {
            element_creation_service,
            lexical_json_converter,
            parent,
        }
    }

    pub(super) fn parent(&self) -> Option<ElementId> {
        self.parent
    }

    pub(super) async fn to_lexical(&self, markdown: &str) -> Result<String, CardToolError> {
        Ok(self
            .lexical_json_converter
            .convert_markdown(markdown)
            .await?)
    }

    pub(super) async fn create(&self, content: CardContent) -> Result<CardOutput, CardToolError> {
        let card_id = Uuid::new_v4();
        self.element_creation_service
            .create_card(CreateCardDto {
                id: card_id,
                meta: CreateMetaDto {
                    name: None,
                    parent: self.parent,
                    origin: Origin::Inherited,
                },
                content,
            })
            .await?;
        Ok(CardOutput { card_id })
    }
}

pub(super) fn validate_sides(front: &str, back: &str) -> Result<(), String> {
    if front.trim().is_empty() || back.trim().is_empty() {
        return Err("The front and the back must both have text".to_string());
    }
    Ok(())
}

/// The approval card for a question and an answer: its two sides.
pub(in crate::ai_integration) fn card_approval_markdown(front: &str, back: &str) -> String {
    let front = approval_field("Front", "front", front);
    let back = approval_field("Back", "back", back);
    format!("{front}\n\n{back}")
}

pub(super) fn card_created_markdown(card: &CardOutput) -> String {
    format!(
        "Created {}",
        element_reference(ElementId::Card(card.card_id))
    )
}

pub(super) fn card_rewritten_markdown(card: &CardOutput) -> String {
    format!(
        "Rewrote {}",
        element_reference(ElementId::Card(card.card_id))
    )
}
