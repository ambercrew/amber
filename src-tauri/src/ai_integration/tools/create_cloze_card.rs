use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ai_integration::tools::app_tool::AppTool;
use crate::ai_integration::tools::card_tool::{
    CardCreator, CardOutput, CardToolError, card_created_markdown,
};
use crate::ai_integration::tools::cloze::Cloze;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;

const DESCRIPTION: &str = "\
Creates a cloze deletion card: a passage with one part hidden, which the user recalls from \
the rest. Follow the card-writing guidelines in your instructions.

Use this for an exact detail that a sentence gives enough context for, such as a key term, \
name, number or date. Use `create_card` for a why, a how, a contrast or a misconception, or when \
the hidden part could be guessed from the sentence's wording alone. To hide several parts of one \
passage, create one card for each, unless they only make sense recalled together.";

#[derive(Deserialize, Debug, Clone, Serialize, schemars::JsonSchema)]
pub struct CreateClozeCardArgs {
    #[schemars(
        description = "The card's text, with the part to hide wrapped in double curly braces, e.g. \"The capital of France is {{Paris}}.\", or {{Paris::city}} to show a hint in its place. In a code block that holds {{, escape what is the code's own: write {{ as \\{\\{, }} as \\}\\}, two backslashes as four, and :: in a hidden part as \\:\\:"
    )]
    pub text: String,
}

pub struct CreateClozeCard {
    creator: CardCreator,
}

impl CreateClozeCard {
    pub(in crate::ai_integration) fn new(creator: CardCreator) -> Self {
        Self { creator }
    }
}

impl Tool for CreateClozeCard {
    const NAME: &'static str = "create_cloze_card";

    type Error = CardToolError;
    type Args = CreateClozeCardArgs;
    type Output = CardOutput;

    fn description(&self) -> String {
        DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(CreateClozeCardArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let cloze = Cloze::parse(&args.text).ok_or(CardToolError::InvalidCloze)?;
        let text = self.creator.to_lexical(&cloze.text_markdown()).await?;
        self.creator
            .create(CardContent::Cloze {
                text: text.into(),
                extra: None,
            })
            .await
    }
}

impl AppTool for CreateClozeCard {
    const REQUIRES_APPROVAL: bool = true;

    fn validate(args: &Self::Args) -> Result<(), String> {
        Cloze::validate(&args.text)
    }

    /// Malformed text falls back to the raw arguments; the call then fails and tells the model why.
    fn approval_markdown(&self, args: &Self::Args) -> Option<String> {
        Some(Cloze::parse(&args.text)?.approval_markdown())
    }

    fn approved_markdown(&self, _args: &Self::Args, output: &Self::Output) -> Option<String> {
        Some(card_created_markdown(output))
    }

    fn location(&self, _args: &Self::Args) -> Option<ElementId> {
        self.creator.parent()
    }
}

#[cfg(test)]
mod tests {
    use crate::ai_integration::tools::create_card::tests::{
        EchoLexicalJsonConverter, initialize_test_injector,
    };
    use crate::elements::repositories::card_repository::CardRepository;

    use std::sync::Arc;

    use uuid::Uuid;

    use crate::ai_integration::tools::approval_field::approval_field;
    use crate::elements::services::element_creation_service::ElementCreationService;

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
        CreateClozeCard::new(CardCreator::new(
            scope.resolve::<dyn ElementCreationService>().await,
            Arc::new(EchoLexicalJsonConverter),
            parent,
        ))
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
            Some(approval_field(
                "Cloze",
                "text",
                "The capital of France is **[Paris]**."
            )),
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

        assert!(matches!(actual, Err(CardToolError::InvalidCloze)));
        assert!(card_repository.get_all().await.unwrap().is_empty());
    }
}
