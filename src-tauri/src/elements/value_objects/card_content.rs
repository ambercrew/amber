use serde::{Deserialize, Serialize};

use crate::elements::utils::cloze_answers::BackAnswers;
use crate::elements::utils::cloze_sides::{cloze_from_sides, cloze_from_text, sides_of_cloze};
use crate::elements::utils::occlusion_sides::{occlusion_from_sides, sides_of_occlusion};
use crate::elements::value_objects::card_sides::CardSides;
use crate::elements::value_objects::card_type::CardType;
use crate::elements::value_objects::lexical_document::LexicalDocument;

/// What a card holds, by its type. Each field is a document of its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum CardContent {
    Basic {
        front: LexicalDocument,
        back: LexicalDocument,
    },
    /// One text, its `cloze` nodes hidden until the answer is shown.
    Cloze {
        text: LexicalDocument,
        /// Shown with the answer, such as Anki's Back Extra; never blank.
        #[serde(default)]
        extra: Option<LexicalDocument>,
    },
    /// One text holding the image an `ImageOcclusion` made it from, its mask lifted to show the answer.
    ImageOcclusion {
        text: LexicalDocument,
        /// Shown with the answer; never blank.
        #[serde(default)]
        extra: Option<LexicalDocument>,
    },
}

impl Default for CardContent {
    fn default() -> Self {
        Self::basic("", "")
    }
}

impl CardContent {
    pub fn basic(front: impl Into<LexicalDocument>, back: impl Into<LexicalDocument>) -> Self {
        Self::Basic {
            front: front.into(),
            back: back.into(),
        }
    }

    /// The content of a card made as two sides, such as an imported one: a cloze when its front hides text.
    pub fn from_sides(sides: CardSides) -> Self {
        Self::reading_sides(sides, BackAnswers::WhenMatching)
    }

    /// A cloze's content after its sides were edited elsewhere, whose back now says what its front hides.
    pub fn from_edited_sides(sides: CardSides) -> Self {
        Self::reading_sides(sides, BackAnswers::Always)
    }

    fn reading_sides(CardSides { front, back }: CardSides, answers: BackAnswers) -> Self {
        match cloze_from_sides(&front, &back, answers) {
            Some((text, extra)) => Self::Cloze { text, extra },
            None => Self::Basic { front, back },
        }
    }

    pub fn card_type(&self) -> CardType {
        match self {
            Self::Basic { .. } => CardType::Basic,
            Self::Cloze { .. } => CardType::Cloze,
            Self::ImageOcclusion { .. } => CardType::ImageOcclusion,
        }
    }

    /// The same content as another type; nothing it holds is lost. Never called for an occlusion.
    pub fn into_type(self, card_type: CardType) -> Self {
        if self.card_type() == card_type {
            return self;
        }
        let sides = self.sides();
        match card_type {
            CardType::Basic => Self::basic(sides.front, sides.back),
            CardType::ImageOcclusion => {
                let (text, extra) = occlusion_from_sides(sides.front, sides.back);
                Self::ImageOcclusion { text, extra }
            }
            CardType::Cloze => match Self::from_sides(sides) {
                // Nothing is hidden yet.
                Self::Basic { front, back } => Self::Cloze {
                    text: cloze_from_text(&front),
                    extra: Some(back),
                }
                .normalized(),
                cloze => cloze,
            },
        }
    }

    /// The card as a question and an answer, for what knows no types, such as Anki.
    pub fn sides(&self) -> CardSides {
        match self {
            Self::Basic { front, back } => CardSides {
                front: front.clone(),
                back: back.clone(),
            },
            Self::Cloze { text, extra } => sides_of_cloze(text, extra.as_ref()),
            Self::ImageOcclusion { text, extra } => sides_of_occlusion(text, extra.as_ref()),
        }
    }

    /// The main document, then the other one if any: what search and find in page go through, in order.
    pub fn documents(&self) -> Vec<&LexicalDocument> {
        match self {
            Self::Basic { front, back } => vec![front, back],
            Self::Cloze { text, extra } | Self::ImageOcclusion { text, extra } => {
                std::iter::once(text).chain(extra).collect()
            }
        }
    }

    pub fn documents_mut(&mut self) -> Vec<&mut LexicalDocument> {
        match self {
            Self::Basic { front, back } => vec![front, back],
            Self::Cloze { text, extra } | Self::ImageOcclusion { text, extra } => {
                std::iter::once(text).chain(extra).collect()
            }
        }
    }

    /// Without an extra that holds nothing, as emptying its editor leaves an empty document.
    pub fn normalized(mut self) -> Self {
        if let Self::Cloze { extra, .. } | Self::ImageOcclusion { extra, .. } = &mut self {
            extra.take_if(|extra| extra.is_blank());
        }
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn document(text: &str) -> LexicalDocument {
        format!(
            r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
        )
        .into()
    }

    #[test]
    fn into_type_basic_hiding_nothing_to_cloze_keeps_its_back_as_extra() {
        // Arrange

        let basic = CardContent::basic(document("Q"), document("A"));

        // Act

        let actual = basic.clone().into_type(CardType::Cloze);

        // Assert

        let expected = CardContent::Cloze {
            text: document("Q"),
            extra: Some(document("A")),
        };
        assert_eq!(expected, actual);
        assert_eq!(basic, actual.into_type(CardType::Basic));
    }

    #[test]
    fn into_type_basic_with_braces_in_code_to_cloze_hides_none_and_reads_back() {
        // Arrange

        let code = r#"{"root":{"children":[{"type":"code","children":[{"type":"text","text":"{{ a }} \\\\d"}]}]}}"#;
        let basic = CardContent::basic(code, document("A"));

        // Act

        let cloze = basic.into_type(CardType::Cloze);

        // Assert

        let CardContent::Cloze { text, .. } = &cloze else {
            panic!("not a cloze");
        };
        assert_eq!(r"\{\{ a \}\} \\\d", text.plain_text());
        let CardContent::Basic { front, .. } = cloze.into_type(CardType::Basic) else {
            panic!("not basic");
        };
        assert_eq!(r"{{ a }} \\d", front.plain_text());
    }

    #[test]
    fn normalized_blank_extra_is_dropped() {
        // Arrange

        let cloze = |extra: Option<LexicalDocument>| CardContent::Cloze {
            text: document("T"),
            extra,
        };

        // Act

        let actual = cloze(Some(document(" "))).normalized();

        // Assert

        assert_eq!(cloze(None), actual);
    }
}
