use super::traits::Element;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::meta::Meta;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Card {
    pub meta: Meta,
    pub content: CardContent,
}

impl Element for Card {
    fn meta(&self) -> &Meta {
        &self.meta
    }
}
