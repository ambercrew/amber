use std::sync::Arc;

use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::ai_integration::entities::message::Message;
use crate::ai_integration::tools::app_tool::AppTool;
use crate::ai_integration::tools::approval_field::approval_note;
use crate::ai_integration::tools::card_images::CardImages;
use crate::ai_integration::tools::card_tool::{
    CardOutput, CardToolError, card_approval_markdown, card_rewritten_markdown, validate_sides,
};
use crate::ai_integration::tools::element_reference::element_reference;
use crate::common::event_manager::EventManager;
use crate::common::services::lexical_json_converter::LexicalJsonConverter;
use crate::elements::dto::update_card_dto::UpdateCardDto;
use crate::elements::events::card_changed_event::emit_card_changed;
use crate::elements::services::element_content_service::ElementContentService;
use crate::elements::utils::lexical_json::element as lexical_element;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::lexical_document::{LexicalDocument, without_image_numbers};

const DESCRIPTION: &str = "\
Rewrites the card the user has open, replacing its front (question) and back (answer), and keeps \
its review history and tags. Use this when the user asks you to improve, fix or rewrite their card, such \
as a leech they keep forgetting. Follow the card-writing guidelines in your instructions. If the \
card asks for several things, rewrite it to test one of them and create cards for the rest. A cloze \
card becomes a question and answer, its Extra kept below the new back, so don't repeat it there; to \
keep it a cloze, or turn a card into one, use `update_cloze_card`. Images read as `[image 1]`: write \
each where it belongs in the new text. One you leave out is kept below it, so only the user can remove an image.";

#[derive(Deserialize, Debug, Clone, Serialize, schemars::JsonSchema)]
pub struct UpdateCardArgs {
    #[schemars(description = "The new front of the card (the question).")]
    pub front: String,
    #[schemars(description = "The new back of the card (the answer).")]
    pub back: String,
}

/// Rewrites the chat's open card in place, shared by `update_card` and `update_cloze_card`. Its review
/// history stays as it is.
pub(in crate::ai_integration) struct CardRewriter {
    element_content_service: Arc<dyn ElementContentService>,
    event_manager: Arc<dyn EventManager>,
    lexical_json_converter: Arc<dyn LexicalJsonConverter>,
    card: Option<Uuid>,
    extra: Option<LexicalDocument>,
    images: CardImages,
}

impl CardRewriter {
    /// `element` is the chat's open element; the tools are only offered when it's a card. `extra` is the
    /// one of the cloze it is, or was when the call was made, which every rewrite keeps.
    pub(in crate::ai_integration) fn new(
        element_content_service: Arc<dyn ElementContentService>,
        event_manager: Arc<dyn EventManager>,
        lexical_json_converter: Arc<dyn LexicalJsonConverter>,
        element: Option<ElementId>,
        extra: Option<LexicalDocument>,
        images: CardImages,
    ) -> Self {
        Self {
            element_content_service,
            event_manager,
            lexical_json_converter,
            card: match element {
                Some(ElementId::Card(id)) => Some(id),
                _ => None,
            },
            extra,
            images,
        }
    }

    pub(super) fn card(&self) -> Option<Uuid> {
        self.card
    }

    /// The card's new fields, given as Markdown, with its images put back where they're written.
    pub(super) async fn to_lexical<const N: usize>(
        &self,
        fields: [&str; N],
    ) -> Result<[LexicalDocument; N], CardToolError> {
        let mut documents = [const { None }; N];
        for (document, markdown) in documents.iter_mut().zip(fields) {
            *document = Some(
                self.lexical_json_converter
                    .convert_markdown(markdown)
                    .await?,
            );
        }
        Ok(self
            .images
            .place(documents.map(|document| document.unwrap_or_default().into())))
    }

    /// The extra to keep below a new back, given as Markdown; `None` when the back already says it.
    fn extra_to_keep(&self, back: &str) -> Option<&LexicalDocument> {
        self.extra
            .as_ref()
            .filter(|extra| !repeats_extra(back, &extra.markdown()))
    }

    /// The question and answer the card becomes, the extra kept as it's stored.
    fn basic(
        &self,
        front: LexicalDocument,
        back: LexicalDocument,
        back_markdown: &str,
    ) -> CardContent {
        let back = match self.extra_to_keep(back_markdown) {
            Some(extra) => back.followed_by(extra),
            None => back,
        };
        CardContent::basic(front, back)
    }

    /// The cloze the card becomes, its extra kept.
    pub(super) fn cloze(&self, text: LexicalDocument) -> CardContent {
        CardContent::Cloze {
            text,
            extra: self.extra.clone(),
        }
    }

    /// Saves the card, with any image `content` leaves out, and has an open view reload it. Leaves its tags, a
    /// `leech` one included, to `clear_leech`.
    pub(super) async fn rewrite(&self, content: CardContent) -> Result<CardOutput, CardToolError> {
        let id = self.card.ok_or(CardToolError::NoCard)?;
        self.element_content_service
            .update_card(UpdateCardDto {
                id,
                content: self.images.keep_all(content),
            })
            .await?;
        emit_card_changed(self.event_manager.as_ref(), id).await;
        Ok(CardOutput { card_id: id })
    }

    /// `fields`, given as Markdown, as the card would hold them, only to tell which images they place.
    fn drafts<const N: usize>(&self, fields: [&str; N]) -> [LexicalDocument; N] {
        self.images.place(fields.map(|markdown| {
            let text = json!({ "type": "text", "text": markdown });
            LexicalDocument::from_blocks(vec![lexical_element("paragraph", vec![text])])
        }))
    }

    /// The approval card: what the open card becomes, `draft` being its content made with `drafts`.
    fn approval_markdown(&self, content_markdown: &str, draft: &CardContent) -> String {
        let card = match self.card {
            Some(id) => element_reference(ElementId::Card(id)),
            None => "the card".to_string(),
        };
        let left_out = match self.images.left_out(draft).concat().len() {
            0 => String::new(),
            1 => "\n\nIts other image is kept below.".to_string(),
            count => format!("\n\nIts {count} other images are kept below."),
        };
        format!("Rewrite {card} as:\n\n{content_markdown}{left_out}")
    }

    pub(super) fn cloze_approval_markdown(&self, content_markdown: &str, text: &str) -> String {
        let [text] = self.drafts([text]);
        self.approval_markdown(content_markdown, &self.cloze(text))
    }

    fn basic_approval_markdown(&self, content_markdown: &str, front: &str, back: &str) -> String {
        let [front, back_draft] = self.drafts([front, back]);
        self.approval_markdown(content_markdown, &self.basic(front, back_draft, back))
    }
}

/// What a cloze's extra is called on the card turning it into a question.
const KEPT_EXTRA_LABEL: &str = "Extra, kept below the back";

/// Whether an answer already says an extra, both Markdown: its lines are among the answer's, whole and in a row.
fn repeats_extra(back: &str, extra: &str) -> bool {
    let lines = |markdown: &str| -> Vec<String> {
        markdown
            .lines()
            .map(|line| line.trim().to_string())
            .filter(|line| !line.is_empty())
            .collect()
    };
    let extra = lines(extra);
    extra.is_empty()
        || lines(&without_image_numbers(back))
            .windows(extra.len())
            .any(|run| run == extra)
}

pub struct UpdateCard {
    rewriter: CardRewriter,
}

impl UpdateCard {
    pub(in crate::ai_integration) fn new(rewriter: CardRewriter) -> Self {
        Self { rewriter }
    }
}

impl Tool for UpdateCard {
    const NAME: &'static str = "update_card";

    type Error = CardToolError;
    type Args = UpdateCardArgs;
    type Output = CardOutput;

    fn description(&self) -> String {
        DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(UpdateCardArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let [front, back] = self.rewriter.to_lexical([&args.front, &args.back]).await?;
        let content = self.rewriter.basic(front, back, &args.back);
        self.rewriter.rewrite(content).await
    }
}

impl AppTool for UpdateCard {
    const REQUIRES_APPROVAL: bool = true;

    fn validate(args: &Self::Args) -> Result<(), String> {
        validate_sides(&args.front, &args.back)
    }

    fn is_applicable(&self, _messages: &[Message]) -> bool {
        self.rewriter.card().is_some()
    }

    fn approval_markdown(&self, args: &Self::Args) -> Option<String> {
        let mut content = card_approval_markdown(&args.front, &args.back);
        if let Some(extra) = self.rewriter.extra_to_keep(&args.back) {
            content.push_str("\n\n");
            content.push_str(&approval_note(KEPT_EXTRA_LABEL, &extra.markdown()));
        }
        Some(
            self.rewriter
                .basic_approval_markdown(&content, &args.front, &args.back),
        )
    }

    fn approved_markdown(&self, _args: &Self::Args, output: &Self::Output) -> Option<String> {
        Some(card_rewritten_markdown(output))
    }
}

#[cfg(test)]
pub(in crate::ai_integration) mod tests {
    use std::sync::Mutex;

    use async_trait::async_trait;

    use crate::ai_integration::tools::card_images::tests::{image, paragraph, text};
    use crate::ai_integration::tools::create_card::tests::EchoLexicalJsonConverter;
    use crate::common::event_manager::MockEventManager;
    use crate::common::repository_error::RepositoryError;
    use crate::elements::dto::set_card_type_dto::SetCardTypeDto;
    use crate::elements::dto::update_extract_dto::UpdateExtractDto;
    use crate::elements::dto::update_learning_asset_dto::UpdateLearningAssetDto;
    use crate::elements::events::card_changed_event::CARD_CHANGED_EVENT;
    use crate::elements::services::update_card_error::UpdateCardError;

    use super::*;

    /// Records the cards saved and the events pushed, in place of the services.
    #[derive(Default)]
    pub(in crate::ai_integration) struct Recorder {
        pub(in crate::ai_integration::tools) saved: Mutex<Vec<(Uuid, CardContent)>>,
        pub(in crate::ai_integration::tools) events: Mutex<Vec<(String, Value)>>,
    }

    pub(in crate::ai_integration) struct RecordingContentService(
        pub(in crate::ai_integration) Arc<Recorder>,
    );

    #[async_trait]
    impl ElementContentService for RecordingContentService {
        async fn update_learning_asset(
            &self,
            _dto: UpdateLearningAssetDto,
        ) -> Result<(), RepositoryError> {
            unimplemented!()
        }
        async fn update_extract(&self, _dto: UpdateExtractDto) -> Result<(), RepositoryError> {
            unimplemented!()
        }
        async fn update_card(&self, dto: UpdateCardDto) -> Result<(), UpdateCardError> {
            self.0.saved.lock().unwrap().push((dto.id, dto.content));
            Ok(())
        }
        async fn set_card_type(
            &self,
            _dto: SetCardTypeDto,
        ) -> Result<CardContent, UpdateCardError> {
            unimplemented!()
        }
    }

    pub(in crate::ai_integration::tools) fn recording_rewriter(
        element: Option<ElementId>,
    ) -> (CardRewriter, Arc<Recorder>) {
        let recorder = Arc::new(Recorder::default());
        let mut event_manager = MockEventManager::new();
        let events = recorder.clone();
        event_manager.expect_push().returning(move |name, body| {
            events.events.lock().unwrap().push((name.to_string(), body));
            Box::pin(async {})
        });
        let rewriter = CardRewriter::new(
            Arc::new(RecordingContentService(recorder.clone())),
            Arc::new(event_manager),
            Arc::new(EchoLexicalJsonConverter),
            element,
            None,
            CardImages::default(),
        );
        (rewriter, recorder)
    }

    fn document(text: &str) -> LexicalDocument {
        format!(
            r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
        )
        .into()
    }

    /// `update_card` on an open cloze whose extra is "A note".
    fn tool_with_extra(card_id: Uuid) -> (UpdateCard, Arc<Recorder>) {
        let (rewriter, recorder) = rewriter_with_extra(card_id, document("A note"));
        (UpdateCard::new(rewriter), recorder)
    }

    pub(in crate::ai_integration::tools) fn rewriter_with_extra(
        card_id: Uuid,
        extra: LexicalDocument,
    ) -> (CardRewriter, Arc<Recorder>) {
        let (mut rewriter, recorder) = recording_rewriter(Some(ElementId::Card(card_id)));
        rewriter.extra = Some(extra);
        (rewriter, recorder)
    }

    #[tokio::test]
    async fn call_cloze_with_an_extra_saves_it_below_the_answer() {
        // Arrange

        let card_id = Uuid::new_v4();
        let (tool, recorder) = tool_with_extra(card_id);
        let args = UpdateCardArgs {
            front: document("Q").to_string(),
            back: document("A").to_string(),
        };

        // Act

        tool.call(&mut ToolContext::default(), args).await.unwrap();

        // Assert

        let back = document("A").followed_by(&document("A note"));
        assert_eq!("A\n\nA note", back.markdown());
        assert_eq!(
            vec![(card_id, CardContent::basic(document("Q"), back))],
            *recorder.saved.lock().unwrap()
        );
    }

    /// `update_card` on `content`, a cloze with its extra or a basic card.
    fn tool_rewriting(card_id: Uuid, content: &CardContent) -> (UpdateCard, Arc<Recorder>) {
        let (mut rewriter, recorder) = recording_rewriter(Some(ElementId::Card(card_id)));
        if let CardContent::Cloze { extra, .. } = content {
            rewriter.extra = extra.clone();
        }
        rewriter.images = CardImages::new(content, Vec::new());
        (UpdateCard::new(rewriter), recorder)
    }

    #[tokio::test]
    async fn call_images_placed_or_left_out_keeps_them_all() {
        // Arrange

        let card_id = Uuid::new_v4();
        let card = CardContent::basic(paragraph(vec![image("a")]), paragraph(vec![image("b")]));
        let (tool, recorder) = tool_rewriting(card_id, &card);
        let args = UpdateCardArgs {
            front: document("What is [image 1]?").to_string(),
            back: document("A").to_string(),
        };

        // Act

        let approval = tool.approval_markdown(&args).unwrap();
        tool.call(&mut ToolContext::default(), args).await.unwrap();

        // Assert

        assert!(approval.ends_with("Its other image is kept below."));
        let saved = &recorder.saved.lock().unwrap()[0].1;
        let sides: Vec<_> = saved
            .documents()
            .iter()
            .map(|side| side.markdown())
            .collect();
        assert_eq!(vec!["What is [image]?", "A\n\n[image]"], sides);
        assert_eq!(image("a"), saved.documents()[0].images()[0]);
        assert_eq!(image("b"), saved.documents()[1].images()[0]);
    }

    #[tokio::test]
    async fn call_back_repeating_an_extra_with_an_image_keeps_the_image_once() {
        // Arrange

        let extra = document("A note").followed_by(&paragraph(vec![image("b")]));
        let card = CardContent::Cloze {
            text: paragraph(vec![image("a"), text("{{T}}")]),
            extra: Some(extra.clone()),
        };
        let (tool, recorder) = tool_rewriting(Uuid::new_v4(), &card);
        // The echoing converter takes JSON, whose lines don't read as the extra's, so they're checked on their own.
        let back = document("A note").followed_by(&document("[image 2]"));
        let args = UpdateCardArgs {
            front: document("[image 1]").to_string(),
            back: "A note\n\n[image 2]".into(),
        };

        // Act

        let approval = tool.approval_markdown(&args).unwrap();
        let [front, back] = tool
            .rewriter
            .to_lexical([args.front.as_str(), back.as_str()])
            .await
            .unwrap();
        let content = tool.rewriter.basic(front, back, &args.back);
        tool.rewriter.rewrite(content).await.unwrap();

        // Assert

        assert!(!approval.contains("kept below"));
        let saved = &recorder.saved.lock().unwrap()[0].1;
        assert_eq!(vec![image("a")], saved.documents()[0].images());
        assert_eq!("A note\n\n[image]", saved.documents()[1].markdown());
        assert_eq!(vec![image("b")], saved.documents()[1].images());
    }

    #[test]
    fn repeats_extra_only_whole_lines_count() {
        // Arrange

        let backs = [
            "The heart pumps blood",
            "Paris\n\nart",
            "Paris\n\n art \nmore",
        ];

        // Act

        let actual = backs.map(|back| repeats_extra(back, "art\n"));

        // Assert

        assert_eq!([false, true, true], actual);
        assert!(!repeats_extra("one\nother\ntwo", "one\n\ntwo"));
    }

    #[tokio::test]
    async fn call_open_card_saves_sides_and_announces_it() {
        // Arrange

        let card_id = Uuid::new_v4();
        let (rewriter, recorder) = recording_rewriter(Some(ElementId::Card(card_id)));
        let tool = UpdateCard::new(rewriter);
        let args = UpdateCardArgs {
            front: "What is $E$?".into(),
            back: "$mc^2$".into(),
        };

        // Act

        let output = tool.call(&mut ToolContext::default(), args).await.unwrap();

        // Assert

        let expected = CardOutput { card_id };
        assert_eq!(expected, output);
        assert_eq!(
            vec![(card_id, CardContent::basic("What is $E$?", "$mc^2$"))],
            *recorder.saved.lock().unwrap()
        );
        let events = recorder.events.lock().unwrap();
        assert_eq!(CARD_CHANGED_EVENT, events[0].0);
        assert_eq!(card_id.to_string(), events[0].1["cardId"]);
    }

    #[tokio::test]
    async fn call_no_open_card_returns_error_and_saves_nothing() {
        // Arrange

        let (rewriter, recorder) = recording_rewriter(Some(ElementId::Extract(Uuid::new_v4())));
        let tool = UpdateCard::new(rewriter);
        let args = UpdateCardArgs {
            front: "Q".into(),
            back: "A".into(),
        };

        // Act

        let result = tool.call(&mut ToolContext::default(), args).await;

        // Assert

        assert!(matches!(result, Err(CardToolError::NoCard)));
        assert!(recorder.saved.lock().unwrap().is_empty());
    }

    #[test]
    fn is_applicable_open_element_kinds_only_offers_it_for_a_card() {
        // Arrange

        let card = UpdateCard::new(recording_rewriter(Some(ElementId::Card(Uuid::new_v4()))).0);
        let extract =
            UpdateCard::new(recording_rewriter(Some(ElementId::Extract(Uuid::new_v4()))).0);
        let none = UpdateCard::new(recording_rewriter(None).0);

        // Act

        let applicable = [card, extract, none].map(|tool| tool.is_applicable(&[]));

        // Assert

        assert_eq!([true, false, false], applicable);
    }

    #[test]
    fn approval_markdown_open_card_names_it_and_shows_new_sides() {
        // Arrange

        let card_id = Uuid::new_v4();
        let tool = tool_with_extra(card_id).0;
        let args = UpdateCardArgs {
            front: "Q".into(),
            back: "A".into(),
        };

        // Act

        let markdown = tool.approval_markdown(&args).unwrap();

        // Assert

        assert_eq!(
            format!(
                "Rewrite {} as:\n\n{}\n\n{}",
                element_reference(ElementId::Card(card_id)),
                card_approval_markdown("Q", "A"),
                approval_note(KEPT_EXTRA_LABEL, "A note")
            ),
            markdown
        );
    }

    #[test]
    fn approval_markdown_extra_only_inside_a_line_of_the_back_still_shown() {
        // Arrange

        let tool = tool_with_extra(Uuid::new_v4()).0;
        let args = |back: &str| UpdateCardArgs {
            front: "Q".into(),
            back: back.into(),
        };

        // Act

        let actual = ["This is A notebook", "A\n\nA note"].map(|back| {
            tool.approval_markdown(&args(back))
                .unwrap()
                .contains(KEPT_EXTRA_LABEL)
        });

        // Assert

        assert_eq!([true, false], actual);
    }
}
