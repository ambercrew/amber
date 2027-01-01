use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ai_integration::entities::message::Message;
use crate::ai_integration::tools::app_tool::AppTool;
use crate::ai_integration::tools::card_tool::{CardOutput, CardToolError, card_rewritten_markdown};
use crate::ai_integration::tools::cloze::Cloze;
use crate::ai_integration::tools::update_card::CardRewriter;

const DESCRIPTION: &str = "\
Rewrites the card the user has open as a cloze deletion: a passage with one part hidden, which \
the user recalls from the rest. It keeps the card's review history. Use this to improve a cloze \
card, or when a passage with a hidden part tests the card's idea better than a question; for a \
question and answer, use `update_card`. Follow the card-writing guidelines in your instructions. \
A cloze card's Extra stays as it is, so ask the user to edit that themselves. Images read as \
`[image 1]`: write each where it belongs in the new text. One you leave out is kept below it, so only the user can remove an image.";

#[derive(Deserialize, Debug, Clone, Serialize, schemars::JsonSchema)]
pub struct UpdateClozeCardArgs {
    #[schemars(
        description = "The card's new text, with the part to hide wrapped in double curly braces, e.g. \"The capital of France is {{Paris}}.\", or {{Paris::city}} to show a hint in its place. In a code block that holds {{, escape what is the code's own: write {{ as \\{\\{, }} as \\}\\}, two backslashes as four, and :: in a hidden part as \\:\\:"
    )]
    pub text: String,
}

pub struct UpdateClozeCard {
    rewriter: CardRewriter,
}

impl UpdateClozeCard {
    pub(in crate::ai_integration) fn new(rewriter: CardRewriter) -> Self {
        Self { rewriter }
    }
}

impl Tool for UpdateClozeCard {
    const NAME: &'static str = "update_cloze_card";

    type Error = CardToolError;
    type Args = UpdateClozeCardArgs;
    type Output = CardOutput;

    fn description(&self) -> String {
        DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(UpdateClozeCardArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let cloze = Cloze::parse(&args.text).ok_or(CardToolError::InvalidCloze)?;
        let [text] = self.rewriter.to_lexical([&cloze.text_markdown()]).await?;
        self.rewriter.rewrite(self.rewriter.cloze(text)).await
    }
}

impl AppTool for UpdateClozeCard {
    const REQUIRES_APPROVAL: bool = true;

    fn validate(args: &Self::Args) -> Result<(), String> {
        Cloze::validate(&args.text)
    }

    fn is_applicable(&self, _messages: &[Message]) -> bool {
        self.rewriter.card().is_some()
    }

    /// Malformed text falls back to the raw arguments; the call then fails and tells the model why.
    fn approval_markdown(&self, args: &Self::Args) -> Option<String> {
        let cloze = Cloze::parse(&args.text)?;
        Some(
            self.rewriter
                .cloze_approval_markdown(&cloze.approval_markdown(), &args.text),
        )
    }

    fn approved_markdown(&self, _args: &Self::Args, output: &Self::Output) -> Option<String> {
        Some(card_rewritten_markdown(output))
    }
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::ai_integration::tools::update_card::tests::{
        recording_rewriter, rewriter_with_extra,
    };
    use crate::elements::value_objects::card_content::CardContent;
    use crate::elements::value_objects::element_id::ElementId;

    use super::*;

    #[tokio::test]
    async fn call_valid_cloze_saves_its_text_with_the_extra() {
        // Arrange

        let card_id = Uuid::new_v4();
        let (rewriter, recorder) = rewriter_with_extra(card_id, "Note".into());
        let tool = UpdateClozeCard::new(rewriter);
        let args = UpdateClozeCardArgs {
            text: "The capital of France is {{Paris}}.".into(),
        };

        // Act

        tool.call(&mut ToolContext::default(), args).await.unwrap();

        // Assert

        let content = CardContent::Cloze {
            text: "The capital of France is {{Paris}}.".into(),
            extra: Some("Note".into()),
        };
        assert_eq!(vec![(card_id, content)], *recorder.saved.lock().unwrap());
    }

    #[tokio::test]
    async fn call_text_without_hidden_part_returns_error_and_saves_nothing() {
        // Arrange

        let (rewriter, recorder) = recording_rewriter(Some(ElementId::Card(Uuid::new_v4())));
        let tool = UpdateClozeCard::new(rewriter);
        let args = UpdateClozeCardArgs {
            text: "No hidden part".into(),
        };

        // Act

        let result = tool.call(&mut ToolContext::default(), args).await;

        // Assert

        assert!(matches!(result, Err(CardToolError::InvalidCloze)));
        assert!(recorder.saved.lock().unwrap().is_empty());
    }
}
