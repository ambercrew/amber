use serde::{Deserialize, Serialize};

/// How a card is shown, edited and answered, and so which fields its `CardContent` has.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CardType {
    #[default]
    Basic,
    /// One text with parts hidden, which the answer fills back in.
    Cloze,
    /// Made and kept by an `ImageOcclusion`, so it can't be changed to or from another type.
    ImageOcclusion,
}

impl CardType {
    pub fn as_str(&self) -> &'static str {
        match self {
            CardType::Basic => "basic",
            CardType::Cloze => "cloze",
            CardType::ImageOcclusion => "imageOcclusion",
        }
    }

    /// Whether a card of this type can be turned into `other`: an occlusion card is made from its mask, so
    /// it stays one, and no other card becomes one.
    pub fn can_become(self, other: CardType) -> bool {
        self == other || (self != CardType::ImageOcclusion && other != CardType::ImageOcclusion)
    }

    /// A type from a newer version reads as basic.
    pub fn from_stored(value: &str) -> Self {
        match value {
            "cloze" => CardType::Cloze,
            "imageOcclusion" => CardType::ImageOcclusion,
            _ => CardType::Basic,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_stored_known_types_round_trips() {
        // Arrange

        let types = [CardType::Basic, CardType::Cloze, CardType::ImageOcclusion];

        // Act

        let actual = types.map(|card_type| CardType::from_stored(card_type.as_str()));

        // Assert

        assert_eq!(types, actual);
    }

    #[test]
    fn from_stored_unknown_type_returns_basic() {
        // Arrange & Act

        let actual = CardType::from_stored("fromANewerVersion");

        // Assert

        assert_eq!(CardType::Basic, actual);
    }
}
