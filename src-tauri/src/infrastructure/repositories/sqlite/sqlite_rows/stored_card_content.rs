//! How `cards.content` holds a card's `CardContent`: its fields as JSON, without the type, which has a
//! column of its own.

use serde::Deserialize;
use serde_json::Value;

use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::card_type::CardType;
use crate::elements::value_objects::lexical_document::LexicalDocument;

pub fn to_stored(content: &CardContent) -> String {
    let mut value = serde_json::to_value(content).expect("CardContent always serializes");
    if let Value::Object(fields) = &mut value {
        fields.remove("type");
    }
    value.to_string()
}

/// The content `to_stored` wrote. A type from a newer version reads as a basic card of what it holds.
pub fn from_stored(card_type: CardType, stored: &str) -> CardContent {
    let Ok(Value::Object(mut fields)) = serde_json::from_str(stored) else {
        return CardContent::default();
    };
    fields.insert("type".into(), card_type.as_str().into());
    CardContent::deserialize(Value::Object(fields.clone())).unwrap_or_else(|_| {
        let field = |names: [&str; 2]| {
            let mut texts = names.iter().filter_map(|name| fields.get(*name)?.as_str());
            LexicalDocument::from(texts.next().unwrap_or_default())
        };
        CardContent::basic(field(["front", "text"]), field(["back", "extra"]))
    })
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
    fn from_stored_every_type_round_trips_to_the_letter() {
        // Arrange

        let contents = [
            CardContent::basic(document("Q"), ""),
            CardContent::Cloze {
                text: document("T"),
                extra: None,
            },
            CardContent::Cloze {
                text: document("T"),
                extra: Some(document("E")),
            },
            CardContent::ImageOcclusion {
                text: document("T"),
                extra: Some(document("E")),
            },
        ];

        // Act

        let actual = contents
            .clone()
            .map(|content| from_stored(content.card_type(), &to_stored(&content)));

        // Assert

        assert_eq!(contents, actual);
    }

    #[test]
    fn from_stored_fields_of_an_unknown_type_reads_them_as_basic() {
        // Arrange

        let stored = r#"{"text":"T","extra":"E","list":["x"]}"#;

        // Act

        let actual = from_stored(CardType::from_stored("list"), stored);

        // Assert

        assert_eq!(CardContent::basic("T", "E"), actual);
    }
}
