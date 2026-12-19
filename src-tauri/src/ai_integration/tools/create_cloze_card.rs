use std::sync::Arc;

use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;
use uuid::Uuid;

use crate::ai_integration::prompts::CREATE_CLOZE_CARD_DESCRIPTION;
use crate::ai_integration::tools::app_tool::AppTool;
use crate::ai_integration::tools::create_card::{CreateCardOutput, card_approved_markdown};
use crate::common::services::lexical_json_converter::{
    LexicalJsonConverter, LexicalJsonConverterError,
};
use crate::elements::dto::create_card_dto::CreateCardDto;
use crate::elements::dto::create_meta_dto::CreateMetaDto;
use crate::elements::services::element_creation_service::{
    ElementCreationError, ElementCreationService,
};
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::origin::Origin;

#[derive(Deserialize, Debug, Clone, Serialize, schemars::JsonSchema)]
pub struct CreateClozeCardArgs {
    #[schemars(
        description = "The card's text, with the part to hide wrapped in double curly braces, e.g. \"The capital of France is {{Paris}}.\", or {{Paris::city}} to show a hint in its place"
    )]
    pub text: String,
}

#[derive(Error, Debug)]
pub enum CreateClozeCardError {
    #[error("The text must wrap each part to hide, one at least, in {{{{ and }}}}")]
    InvalidCloze,
    #[error("Failed to create the card")]
    Creation(#[from] ElementCreationError),
    #[error("Failed to convert the card content")]
    Conversion(#[from] LexicalJsonConverterError),
}

#[derive(Debug, PartialEq, Eq)]
enum ClozePart<'a> {
    Text(&'a str),
    Hidden {
        answer: &'a str,
        hint: Option<&'a str>,
    },
}

/// A text with parts hidden, written as `{{answer}}` or `{{answer::hint}}`; Anki's `{{c1::answer}}` works too.
#[derive(Debug, PartialEq, Eq)]
pub(super) struct Cloze<'a>(Vec<ClozePart<'a>>);

impl<'a> Cloze<'a> {
    /// `None` when nothing is hidden, or a part is empty or left open.
    pub(super) fn parse(text: &'a str) -> Option<Self> {
        let mut parts = Vec::new();
        let mut from = 0;
        while let Some(start) = find_opening(text, from) {
            let hidden = &text[start + 2..];
            let end = find_closing(hidden)?;
            parts.push(ClozePart::Text(&text[from..start]));
            parts.push(hidden_part(&hidden[..end])?);
            from = start + 2 + end + 2;
        }
        if parts.is_empty() {
            return None;
        }
        parts.push(ClozePart::Text(&text[from..]));
        Some(Self(parts))
    }

    /// The text for the editor, each hidden part as `{{answer::hint}}`, as a cloze card's text writes it.
    pub(super) fn text_markdown(&self) -> String {
        self.render(|answer, hint| match hint {
            Some(hint) => format!("{{{{{answer}::{hint}}}}}"),
            None => format!("{{{{{answer}}}}}"),
        })
    }

    /// The text as the approval card shows it, its hidden parts standing out.
    pub(super) fn approval_markdown(&self) -> String {
        self.render(|answer, hint| match hint {
            Some(hint) => format!("**[{answer}]** (hint: {hint})"),
            None => format!("**[{answer}]**"),
        })
    }

    fn render(&self, hidden: impl Fn(&str, Option<&str>) -> String) -> String {
        self.0
            .iter()
            .map(|part| match part {
                ClozePart::Text(text) => text.to_string(),
                ClozePart::Hidden { answer, hint } => hidden(answer, *hint),
            })
            .collect()
    }
}

fn hidden_part(part: &str) -> Option<ClozePart<'_>> {
    if find_opening(part, 0).is_some() {
        return None;
    }
    let part = match part.split_once("::") {
        Some((number, answer)) if is_cloze_number(number) => answer,
        _ => part,
    };
    let (answer, hint) = match part.rsplit_once("::") {
        // Not the `::` of code, as in `std::vector`.
        Some((answer, hint))
            if !answer.trim().is_empty()
                && !hint.trim().is_empty()
                && answer.matches('`').count().is_multiple_of(2) =>
        {
            (answer, Some(hint.trim()))
        }
        _ => (part, None),
    };
    (!answer.trim().is_empty()).then_some(ClozePart::Hidden { answer, hint })
}

fn is_cloze_number(text: &str) -> bool {
    text.strip_prefix('c')
        .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()))
}

/// The next `{{` that isn't TeX's own, as in `$\frac{{a}}{b}$`. A `$` alone doesn't tell, as it may be a price.
fn find_opening(text: &str, from: usize) -> Option<usize> {
    text[from..]
        .match_indices("{{")
        .map(|(index, _)| from + index)
        .find(|index| !is_tex_argument(&text[..*index]))
}

/// Whether a brace after `before` would open an argument in an equation.
fn is_tex_argument(before: &str) -> bool {
    let command = before.trim_end_matches(|ch: char| ch.is_ascii_alphabetic());
    let follows_tex = before.ends_with(['^', '_', '}'])
        || (command.len() < before.len() && command.ends_with('\\'));
    follows_tex && !before.matches('$').count().is_multiple_of(2)
}

/// Where the part ends: at the first `}}` that leaves its own braces paired, as TeX may end in some.
fn find_closing(hidden: &str) -> Option<usize> {
    let ends = || (0..hidden.len()).filter(|index| hidden.as_bytes()[*index..].starts_with(b"}}"));
    ends()
        .find(|end| {
            let part = &hidden[..*end];
            part.matches('{').count() == part.matches('}').count()
        })
        .or_else(|| ends().next())
}

pub struct CreateClozeCard {
    element_creation_service: Arc<dyn ElementCreationService>,
    lexical_json_converter: Arc<dyn LexicalJsonConverter>,
    parent: Option<ElementId>,
}

impl CreateClozeCard {
    pub fn new(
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
}

impl Tool for CreateClozeCard {
    const NAME: &'static str = "create_cloze_card";

    type Error = CreateClozeCardError;
    type Args = CreateClozeCardArgs;
    type Output = CreateCardOutput;

    fn description(&self) -> String {
        CREATE_CLOZE_CARD_DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(CreateClozeCardArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let cloze = Cloze::parse(&args.text).ok_or(CreateClozeCardError::InvalidCloze)?;

        let text = self
            .lexical_json_converter
            .convert_markdown(&cloze.text_markdown())
            .await?;

        let card_id = Uuid::new_v4();
        let dto = CreateCardDto {
            id: card_id,
            meta: CreateMetaDto {
                name: None,
                parent: self.parent,
                origin: Origin::Inherited,
            },
            content: CardContent::Cloze {
                text: text.into(),
                extra: None,
            },
        };

        self.element_creation_service.create_card(dto).await?;

        Ok(CreateCardOutput { card_id })
    }
}

impl AppTool for CreateClozeCard {
    const REQUIRES_APPROVAL: bool = true;

    /// Malformed text falls back to the raw arguments; the call then fails and tells the model why.
    fn approval_markdown(&self, args: &Self::Args) -> Option<String> {
        Some(Cloze::parse(&args.text)?.approval_markdown())
    }

    fn approved_markdown(&self, _args: &Self::Args, output: &Self::Output) -> Option<String> {
        Some(card_approved_markdown(output.card_id))
    }

    fn location(&self, _args: &Self::Args) -> Option<ElementId> {
        self.parent
    }
}

#[cfg(test)]
mod tests {
    use crate::ai_integration::tools::create_card::tests::{
        EchoLexicalJsonConverter, initialize_test_injector,
    };
    use crate::elements::repositories::card_repository::CardRepository;

    use super::*;

    fn args(text: &str) -> CreateClozeCardArgs {
        CreateClozeCardArgs {
            text: text.to_string(),
        }
    }

    async fn create_tool(
        scope: &injector::injector_scope::InjectorScope<'_>,
        parent: Option<ElementId>,
    ) -> CreateClozeCard {
        CreateClozeCard::new(
            scope.resolve::<dyn ElementCreationService>().await,
            Arc::new(EchoLexicalJsonConverter),
            parent,
        )
    }

    #[test]
    fn parse_parts_to_hide_splits_the_text_around_them() {
        // Arrange

        let text = "{{Paris::city}} is in {{c1::France}}, not {{`std::vector`}}.";

        // Act

        let actual = Cloze::parse(text);

        // Assert

        let hidden = |answer, hint| ClozePart::Hidden { answer, hint };
        let expected = Cloze(vec![
            ClozePart::Text(""),
            hidden("Paris", Some("city")),
            ClozePart::Text(" is in "),
            hidden("France", None),
            ClozePart::Text(", not "),
            hidden("`std::vector`", None),
            ClozePart::Text("."),
        ]);
        assert_eq!(Some(expected), actual);
    }

    #[test]
    fn parse_braces_in_tex_hides_only_the_part_outside_it() {
        // Arrange

        let text = r"$\frac{{a}}{b}$ is {{$x^{2^{3}}$}}";

        // Act

        let actual = Cloze::parse(text).unwrap();

        // Assert

        let expected = r"$\frac{{a}}{b}$ is {{$x^{2^{3}}$}}";
        assert_eq!(expected, actual.text_markdown());
    }

    #[test]
    fn parse_price_before_the_hidden_part_still_finds_it() {
        // Arrange & Act

        let actual = Cloze::parse("For $5 you get {{bread}}").unwrap();

        // Assert

        assert_eq!("For $5 you get **[bread]**", actual.approval_markdown());
    }

    #[test]
    fn parse_prices_around_several_parts_hides_every_part() {
        // Arrange & Act

        let actual = Cloze::parse("From $5 in {{1990}} to {{$9}} in {{2020}}").unwrap();

        // Assert

        assert_eq!(
            "From $5 in **[1990]** to **[$9]** in **[2020]**",
            actual.approval_markdown()
        );
    }

    #[test]
    fn parse_nothing_hidden_or_malformed_returns_none() {
        // Arrange

        let texts = ["Paris", "It is {{ }}.", "It is {{Paris", "{{a {{b}} c}}"];

        // Act

        let actual = texts.map(Cloze::parse);

        // Assert

        assert_eq!([None, None, None, None], actual);
    }

    #[test]
    fn text_markdown_anki_number_and_hint_writes_the_syntax_without_the_number() {
        // Arrange

        let cloze = Cloze::parse("He said {{c1::yes::a \"word\"}}.").unwrap();

        // Act

        let actual = cloze.text_markdown();

        // Assert

        assert_eq!("He said {{yes::a \"word\"}}.", actual);
    }

    #[test]
    fn text_markdown_answer_in_code_with_its_own_separator_writes_it_as_is() {
        // Arrange

        let cloze = Cloze::parse("Use {{`std::vector`}} here").unwrap();

        // Act

        let actual = cloze.text_markdown();

        // Assert

        // Code holds no syntax, so its `::` is never a hint's.
        assert_eq!("Use {{`std::vector`}} here", actual);
    }

    #[tokio::test]
    async fn approval_markdown_valid_text_shows_it_with_the_hidden_part_standing_out() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let tool = create_tool(&scope, Some(ElementId::Folder(Uuid::new_v4()))).await;

        // Act

        let actual = tool.approval_markdown(&args("The capital of France is {{Paris}}."));

        // Assert

        assert_eq!(
            Some("The capital of France is **[Paris]**.".to_string()),
            actual
        );
    }

    #[tokio::test]
    async fn location_with_parent_returned_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let parent = ElementId::Folder(Uuid::new_v4());
        let tool = create_tool(&scope, Some(parent)).await;

        // Act

        let actual = tool.location(&args("The capital of France is {{Paris}}."));

        // Assert

        assert_eq!(Some(parent), actual);
    }

    #[tokio::test]
    async fn approval_markdown_invalid_text_returned_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let tool = create_tool(&scope, None).await;

        // Act

        let actual = tool.approval_markdown(&args("No hidden part"));

        // Assert

        assert_eq!(None, actual);
    }

    #[tokio::test]
    async fn call_valid_text_creates_a_cloze_card_hiding_the_part() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let tool = create_tool(&scope, None).await;

        // Act

        let actual = tool
            .call(
                &mut ToolContext::default(),
                args("The capital of France is {{Paris}}."),
            )
            .await
            .unwrap();

        // Assert

        let cards = card_repository.get_all().await.unwrap();
        assert_eq!(1, cards.len());
        assert_eq!(cards[0].meta.element_id.id(), actual.card_id);
        let expected = CardContent::Cloze {
            text: "The capital of France is {{Paris}}.".into(),
            extra: None,
        };
        assert_eq!(expected, cards[0].content);
    }

    #[tokio::test]
    async fn call_invalid_text_created_no_card() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let tool = create_tool(&scope, None).await;

        // Act

        let actual = tool
            .call(&mut ToolContext::default(), args("No hidden part"))
            .await;

        // Assert

        assert!(matches!(actual, Err(CreateClozeCardError::InvalidCloze)));
        assert!(card_repository.get_all().await.unwrap().is_empty());
    }
}
