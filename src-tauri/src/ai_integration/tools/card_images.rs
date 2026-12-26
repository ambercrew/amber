use serde_json::Value;

use crate::elements::utils::lexical_json::element;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::lexical_document::LexicalDocument;

/// The images of the card being rewritten, which the model only sees as `[image 1]`.
#[derive(Debug, Clone, Default)]
pub(in crate::ai_integration) struct CardImages {
    /// As they were numbered for the model when it made the call.
    numbered: Vec<Value>,
    /// The card's now, by field: a rewrite loses none of these.
    current: Vec<Vec<Value>>,
}

impl CardImages {
    /// `captured` are the card's images when the call was made; none for a call saved without them.
    pub(in crate::ai_integration) fn new(content: &CardContent, captured: Vec<Value>) -> Self {
        let current: Vec<_> = content
            .documents()
            .into_iter()
            .map(LexicalDocument::images)
            .collect();
        let numbered = if captured.is_empty() {
            current.concat()
        } else {
            captured
        };
        Self { numbered, current }
    }

    /// `documents` with their placeholders turned back into the images. One without a number takes the next
    /// image not placed yet.
    pub(super) fn place<const N: usize>(
        &self,
        documents: [LexicalDocument; N],
    ) -> [LexicalDocument; N] {
        if self.numbered.is_empty() {
            return documents;
        }
        let mut placed = vec![false; self.numbered.len()];
        documents.map(|document| {
            document.placing_images(|number| {
                let index = match number {
                    Some(number) => number.checked_sub(1)?,
                    None => placed.iter().position(|placed| !placed)?,
                };
                let image = self.numbered.get(index)?;
                placed[index] = true;
                Some(image.clone())
            })
        })
    }

    /// The card's images `content` leaves out, by the field they're in now.
    pub(super) fn left_out(&self, content: &CardContent) -> Vec<Vec<Value>> {
        let kept: Vec<Value> = content
            .documents()
            .into_iter()
            .flat_map(LexicalDocument::images)
            .collect();
        let is_kept = |image: &Value| kept.iter().any(|kept| kept["src"] == image["src"]);
        self.current
            .iter()
            .map(|images| {
                images
                    .iter()
                    .filter(|image| !is_kept(image))
                    .cloned()
                    .collect()
            })
            .collect()
    }

    /// `content` with the images it leaves out below the question or, for those shown with the answer, below that.
    pub(super) fn keep_all(&self, mut content: CardContent) -> CardContent {
        let mut left_out = self.left_out(&content).into_iter().map(|images| {
            (!images.is_empty())
                .then(|| LexicalDocument::from_blocks(vec![element("paragraph", images)]))
        });
        let (question, answer) = (left_out.next().flatten(), left_out.next().flatten());
        match &mut content {
            CardContent::Basic { front, back } => {
                append(front, question);
                append(back, answer);
            }
            CardContent::Cloze { text, extra } | CardContent::ImageOcclusion { text, extra } => {
                append(text, question);
                if answer.is_some() {
                    append(extra.get_or_insert_default(), answer);
                }
            }
        }
        content
    }
}

fn append(document: &mut LexicalDocument, images: Option<LexicalDocument>) {
    if let Some(images) = images {
        *document = document.followed_by(&images);
    }
}

#[cfg(test)]
pub(super) mod tests {
    use serde_json::json;

    use super::*;

    pub(in crate::ai_integration::tools) fn image(src: &str) -> Value {
        json!({ "type": "image", "src": src })
    }

    pub(in crate::ai_integration::tools) fn paragraph(children: Vec<Value>) -> LexicalDocument {
        LexicalDocument::from_blocks(vec![element("paragraph", children)])
    }

    pub(in crate::ai_integration::tools) fn text(text: &str) -> Value {
        json!({ "type": "text", "text": text, "format": 0 })
    }

    #[test]
    fn place_numbered_and_plain_placeholders_puts_each_image_back() {
        // Arrange

        let card = CardContent::basic(paragraph(vec![image("a")]), paragraph(vec![image("b")]));
        let images = CardImages::new(&card, Vec::new());
        let front = paragraph(vec![text("See [image 2] here, not [image 9]")]);
        let back = paragraph(vec![text("[image]")]);

        // Act

        let actual = images.place([front, back]);

        // Assert

        let expected = [
            paragraph(vec![text("See "), image("b"), text(" here, not [image 9]")]),
            paragraph(vec![image("a")]),
        ];
        assert_eq!(expected, actual);
    }

    #[test]
    fn place_placeholder_in_code_stays_text() {
        // Arrange

        let card = CardContent::basic(paragraph(vec![image("a")]), "");
        let code = json!({ "type": "text", "text": "[image 1]", "format": 16 });

        // Act

        let actual = CardImages::new(&card, Vec::new()).place([paragraph(vec![code.clone()])]);

        // Assert

        assert_eq!([paragraph(vec![code])], actual);
    }

    #[test]
    fn place_card_changed_since_the_call_uses_the_captured_numbers() {
        // Arrange

        let card = CardContent::basic(paragraph(vec![image("b"), image("a")]), "");
        let images = CardImages::new(&card, vec![image("a"), image("b")]);

        // Act

        let actual = images.place([paragraph(vec![text("[image 1]")])]);

        // Assert

        assert_eq!([paragraph(vec![image("a")])], actual);
    }

    #[test]
    fn keep_all_images_left_out_go_below_the_side_they_were_on() {
        // Arrange

        let card = CardContent::basic(paragraph(vec![image("a")]), paragraph(vec![image("b")]));
        let images = CardImages::new(&card, Vec::new());
        let question = paragraph(vec![text("Q")]);
        let answer = paragraph(vec![text("A")]);
        let cloze = CardContent::Cloze {
            text: question.clone(),
            extra: None,
        };

        // Act

        let basic = images.keep_all(CardContent::basic(question.clone(), answer.clone()));
        let cloze = images.keep_all(cloze);

        // Assert

        let below_question = question.followed_by(&paragraph(vec![image("a")]));
        let answer_image = paragraph(vec![image("b")]);
        assert_eq!(
            CardContent::basic(below_question.clone(), answer.followed_by(&answer_image)),
            basic
        );
        assert_eq!(
            CardContent::Cloze {
                text: below_question,
                extra: Some(answer_image)
            },
            cloze
        );
    }
}
