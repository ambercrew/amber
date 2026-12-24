use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::lexical_document::LexicalDocument;

/// A card's fields that aren't empty, each with its label, their images numbered through the card.
fn labelled_fields(content: &CardContent) -> Vec<(&'static str, LexicalDocument)> {
    let mut image_count = 0;
    let labels = match content {
        CardContent::Basic { .. } => ["Front", "Back"],
        CardContent::Cloze { .. } | CardContent::ImageOcclusion { .. } => ["Text", "Extra"],
    };
    content
        .documents()
        .into_iter()
        .zip(labels)
        .map(|(document, label)| (label, document.numbering_images(&mut image_count)))
        .filter(|(_, document)| !document.markdown().is_empty())
        .collect()
}

/// Each field of a card that isn't empty as Markdown, under its label.
pub(in crate::ai_integration) fn card_fields(content: &CardContent) -> Vec<String> {
    labelled_fields(content)
        .into_iter()
        .map(|(label, document)| format!("{label}:\n{}", document.markdown()))
        .collect()
}

/// A card's top-level blocks as Markdown, each field's first one under its label.
pub(in crate::ai_integration) fn card_blocks(content: &CardContent) -> Vec<String> {
    labelled_fields(content)
        .into_iter()
        .flat_map(|(label, document)| {
            let mut blocks = document.block_markdowns();
            if let Some(first) = blocks.first_mut() {
                first.insert_str(0, &format!("{label}:\n"));
            }
            blocks
        })
        .collect()
}
