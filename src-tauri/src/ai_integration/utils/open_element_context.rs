use crate::ai_integration::services::element_reader::ReadingPlace;
use crate::ai_integration::tools::element_reference::element_reference;
use crate::ai_integration::utils::card_text::card_fields;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;

/// What the context says of an open element whose content it doesn't hold: how much there is to read, and
/// what the user sees of it. `place` is `None` when there's nothing to read, as in a PDF.
pub(in crate::ai_integration) fn unseen_content_context(place: Option<ReadingPlace>) -> String {
    let Some(place) = place else {
        return "- You can't see its content, only what the user attaches.".to_string();
    };
    let blocks = match place.block_count {
        1 => "1 block".to_string(),
        count => format!("{count} blocks"),
    };
    let on_screen = place.viewed_blocks.map_or_else(String::new, |(first, last)| {
        format!(
            " Blocks {first} to {last}, counted from 0, are on the user's screen right now, so that's what \
\"this section\", \"this\" or \"here\" most likely means."
        )
    });
    format!(
        "- Its content isn't shown here, so read or search it before answering about it or changing it. It's {blocks} \
long.{on_screen}"
    )
}

/// Where a new card goes, as the model can't choose it and has to know when it's the wrong place. A parent
/// that hasn't synced yet has no name.
pub(in crate::ai_integration) fn new_cards_context(
    parent: Option<(ElementId, Option<&str>)>,
) -> String {
    match parent {
        Some((id, None)) => format!(
            "- New cards go in the {} the open card is in ({}).",
            id.element_name(),
            element_reference(id)
        ),
        Some((id, Some(name))) => format!(
            "- New cards go in the {} named \"{name}\" ({}).",
            id.element_name(),
            element_reference(id)
        ),
        None => "- New cards go at the top level of the user's library, in no element.".to_string(),
    }
}

/// The longest open card the context holds, in characters, as it's sent with every message.
const MAX_OPEN_CARD_CHARS: usize = 4_000;

/// The open card's content for the context. `None` for an image occlusion, whose content is its image, and
/// for a card that's too long.
pub(in crate::ai_integration) fn open_card_context(content: &CardContent) -> Option<String> {
    let kind = match content {
        CardContent::Basic { .. } => "basic",
        CardContent::Cloze { .. } => "cloze",
        CardContent::ImageOcclusion { .. } => return None,
    };
    let card = card_fields(content).join("\n\n");
    if card.is_empty() {
        return Some(
            "- The card is empty, so you can write it without asking for its text.".into(),
        );
    }
    if card.chars().count() > MAX_OPEN_CARD_CHARS {
        return None;
    }
    Some(format!(
        "- This is the card's current content. The user may be trying to recall it, so don't give its \
answer away unless they ask for it or are working on the card itself. `[image 1]` stands for an image you \
can't see.\n\
<card type=\"{kind}\">\n{card}\n</card>"
    ))
}

/// How many of the cards already made the context may list.
pub(in crate::ai_integration) const MAX_EXISTING_CARDS: usize = 15;
/// The longest one is listed, and all of them together, in characters, as they're sent with every message.
const MAX_EXISTING_CARD_CHARS: usize = 200;
const MAX_EXISTING_CARDS_CHARS: usize = 2_000;

/// The cards already made from what's open, newest first, so the model doesn't make them again.
/// `None` when there are none to list.
pub(in crate::ai_integration) fn existing_cards_context(cards: &[CardContent]) -> Option<String> {
    let mut left = MAX_EXISTING_CARDS_CHARS;
    let mut lines = Vec::new();
    for line in cards.iter().filter_map(card_line) {
        let length = line.chars().count();
        if lines.len() == MAX_EXISTING_CARDS || length > left {
            lines.push("(There are more, older ones.)".to_string());
            break;
        }
        left -= length;
        lines.push(line);
    }
    if lines.is_empty() {
        return None;
    }
    Some(format!(
        "- These cards already exist here, newest first, long ones cut short. They're listed so you don't \
make another that tests the same thing. The user may be learning them, so don't give their answers away \
unless asked.\n<existing_cards>\n{}\n</existing_cards>",
        lines.join("\n")
    ))
}

/// A card on one line, cut to `MAX_EXISTING_CARD_CHARS`. `None` for an image occlusion or an empty card.
fn card_line(content: &CardContent) -> Option<String> {
    if matches!(content, CardContent::ImageOcclusion { .. }) {
        return None;
    }
    let one_line = |markdown: String| markdown.split_whitespace().collect::<Vec<_>>().join(" ");
    let fields: Vec<String> = content
        .documents()
        .into_iter()
        .map(|document| one_line(document.markdown()))
        .filter(|field| !field.is_empty())
        .collect();
    if fields.is_empty() {
        return None;
    }
    let line = fields.join(" → ");
    let cut: String = line.chars().take(MAX_EXISTING_CARD_CHARS).collect();
    let ellipsis = if cut.len() < line.len() { "…" } else { "" };
    Some(format!("- {cut}{ellipsis}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn document(text: &str) -> String {
        format!(
            r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
        )
    }

    #[test]
    fn open_card_context_cloze_without_extra_holds_only_its_text() {
        // Arrange

        let content = CardContent::Cloze {
            text: document("The capital is {{Paris}}.").into(),
            extra: None,
        };

        // Act

        let actual = open_card_context(&content).unwrap();

        // Assert

        assert!(
            actual.ends_with("<card type=\"cloze\">\nText:\nThe capital is {{Paris}}.\n</card>")
        );
    }

    #[test]
    fn open_card_context_empty_card_said_it_can_be_written() {
        // Arrange & Act

        let actual = open_card_context(&CardContent::default()).unwrap();

        // Assert

        assert!(actual.contains("The card is empty"));
    }

    #[test]
    fn open_card_context_occlusion_or_too_long_returned_none() {
        // Arrange

        let occlusion = CardContent::ImageOcclusion {
            text: document("Label").into(),
            extra: None,
        };
        let long = CardContent::basic(document(&"a".repeat(MAX_OPEN_CARD_CHARS)), "");

        // Act

        let actual = [occlusion, long]
            .iter()
            .map(open_card_context)
            .collect::<Vec<_>>();

        // Assert

        assert_eq!(vec![None, None], actual);
    }

    #[test]
    fn existing_cards_context_cards_listed_on_a_line_each_without_occlusions() {
        // Arrange

        let cards = [
            CardContent::basic(document("Question"), document("Answer")),
            CardContent::ImageOcclusion {
                text: document("Label").into(),
                extra: None,
            },
            CardContent::Cloze {
                text: document("It is {{Paris}}.").into(),
                extra: None,
            },
        ];

        // Act

        let actual = existing_cards_context(&cards).unwrap();

        // Assert

        assert!(actual.ends_with(
            "<existing_cards>\n- Question → Answer\n- It is {{Paris}}.\n</existing_cards>"
        ));
    }

    #[test]
    fn existing_cards_context_more_than_fit_said_there_are_more() {
        // Arrange

        let many = vec![CardContent::basic(document("Q"), ""); MAX_EXISTING_CARDS + 1];
        let long = vec![CardContent::basic(document(&"a".repeat(500)), ""); MAX_EXISTING_CARDS];

        // Act

        let actual = [many, long].map(|cards| existing_cards_context(&cards).unwrap());

        // Assert

        for context in actual {
            assert!(context.contains("(There are more, older ones.)"));
            assert!(context.chars().count() < MAX_EXISTING_CARDS_CHARS + 500);
        }
    }

    #[test]
    fn existing_cards_context_no_cards_returned_none() {
        // Arrange & Act

        let actual = existing_cards_context(&[]);

        // Assert

        assert_eq!(None, actual);
    }

    #[test]
    fn unseen_content_context_screen_known_or_not_said_what_is_on_it_only_when_known() {
        // Arrange

        let place = |viewed_blocks| ReadingPlace {
            block_count: 200,
            viewed_blocks,
        };

        // Act

        let actual =
            [Some((142, 149)), None].map(|viewed| unseen_content_context(Some(place(viewed))));

        // Assert

        assert!(actual[0].contains("Blocks 142 to 149"));
        assert!(actual[1].contains("200 blocks") && !actual[1].contains("screen"));
    }
}
