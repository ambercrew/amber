use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use rig::completion::{PromptError, StructuredOutputError};
use rig::extractor::ExtractorBuilder;

use crate::ai_integration::dto::recall_coach_dto::{
    EarlierRecallTryDto, RecallFeedbackRequestDto, RecallSectionRequestDto,
};
use crate::ai_integration::json_schemas::recall_feedback as schema;
use crate::ai_integration::prompts::preamble_recall_feedback;
use crate::ai_integration::services::ai_client_provider::AiClientProvider;
use crate::ai_integration::services::recall_coach::{
    RecallCoach, RecallCoachError, RecallFeedbackJob,
};
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::recall::services::recall_section_service::RecallSectionService;
use crate::recall::utils::quote_locator::locate_quote;
use crate::recall::utils::recall_sections::section_text;
use crate::recall::value_objects::recall_feedback::{
    RecallFeedback, RecallFeedbackPoint, RecallPointKind,
};

/// A small local model sometimes answers in prose instead of calling `submit`; one retry usually fixes it.
const RECALL_RETRIES: usize = 1;
/// About 6,000 words, so a long section still fits a small model's context.
const MAX_SECTION_CHARS: usize = 36_000;
const MAX_COVERED_POINTS: usize = 3;
const MAX_MISSED_POINTS: usize = 4;
const MAX_INCORRECT_POINTS: usize = 4;
/// The prompt asks for about 40; longer is a whole passage, too much to restudy as one extract.
const MAX_QUOTE_WORDS: usize = 60;

#[derive(ScopeInjectable)]
pub struct DefaultRecallCoach {
    ai_client_provider: Arc<dyn AiClientProvider>,
    recall_section_service: Arc<dyn RecallSectionService>,
}

impl DefaultRecallCoach {
    async fn section_blocks(
        &self,
        section: &RecallSectionRequestDto,
    ) -> Result<Vec<LearningAssetBlock>, RecallCoachError> {
        let blocks = self
            .recall_section_service
            .get_section_blocks(section.learning_asset_id, section.start, section.end)
            .await?;
        if blocks.iter().all(|block| block.text.trim().is_empty()) {
            return Err(RecallCoachError::EmptySection);
        }
        Ok(blocks)
    }
}

#[async_trait]
impl RecallCoach for DefaultRecallCoach {
    async fn prepare_feedback(
        &self,
        request: RecallFeedbackRequestDto,
    ) -> Result<RecallFeedbackJob, RecallCoachError> {
        let blocks = self.section_blocks(&request.section).await?;
        let mut prompt = section_prompt(&request.section.heading, &blocks);
        prompt.push_str(&earlier_tries_prompt(&request.earlier_tries));
        prompt.push_str(&format!(
            "<recall>\n{}\n</recall>",
            recall_text(&request.answer)
        ));
        // `get_client` refuses when AI is off, the only switch feedback needs: it's sent only on request.
        Ok(RecallFeedbackJob {
            client: self.ai_client_provider.get_client().await?,
            model: self.ai_client_provider.get_completion_model_name().await?,
            prompt,
            blocks,
        })
    }
}

impl RecallFeedbackJob {
    /// Asks the model, keeping the points whose quotes are in the section.
    pub async fn run(self) -> Result<RecallFeedback, RecallCoachError> {
        let builder = self
            .client
            .agent(self.model)
            .preamble(preamble_recall_feedback());
        let extractor = ExtractorBuilder::<schema::RecallFeedback>::from_agent_builder(builder)
            .retries(RECALL_RETRIES)
            .build();
        let feedback = match extractor.extract(self.prompt).await {
            Ok(response) => response.output,
            Err(StructuredOutputError::Prompt(PromptError::Provider(error))) => {
                return Err(error.report().into());
            }
            Err(StructuredOutputError::Prompt(PromptError::Report(report))) => {
                return Err(report.into());
            }
            Err(err) => return Err(RecallCoachError::Extraction(Box::new(err))),
        };
        Ok(checked_feedback(&self.blocks, feedback))
    }
}

/// What the reader wrote, or a note that it's empty (a finished try they emptied), never an empty tag.
fn recall_text(answer: &str) -> &str {
    match answer.trim() {
        "" => "(Nothing: the reader couldn't remember anything.)",
        text => text,
    }
}

/// The section as the prompts quote it, cut short if it's longer than a small model can take.
fn section_prompt(heading: &str, blocks: &[LearningAssetBlock]) -> String {
    let mut text = section_text(blocks);
    if let Some((cut, _)) = text.char_indices().nth(MAX_SECTION_CHARS) {
        text.truncate(cut);
        text.push_str(" […]");
    }
    format!(
        "<section heading=\"{}\">\n{text}\n</section>\n\n",
        heading.trim().replace('"', "'")
    )
}

/// The earlier tries with the points their feedback made, without quotes, which the model needn't repeat.
fn earlier_tries_prompt(tries: &[EarlierRecallTryDto]) -> String {
    if tries.is_empty() {
        return String::new();
    }
    let mut prompt = String::from("<earlier_tries>\n");
    for (index, earlier) in tries.iter().enumerate() {
        prompt.push_str(&format!(
            "<try number=\"{}\">\n<recall>\n{}\n</recall>\n",
            index + 1,
            recall_text(&earlier.answer)
        ));
        if let Some(feedback) = &earlier.feedback {
            prompt.push_str("<feedback>\n");
            for point in &feedback.points {
                let kind = match point.kind {
                    RecallPointKind::Covered => "covered",
                    RecallPointKind::Missed => "missed",
                    RecallPointKind::Incorrect => "incorrect",
                };
                prompt.push_str(&format!("- {kind}: {}\n", point.point));
            }
            prompt.push_str("</feedback>\n");
        }
        prompt.push_str("</try>\n");
    }
    prompt.push_str("</earlier_tries>\n\n");
    prompt
}

/// Keeps the points whose quote is in the section, pointing each at its block, within the caps per kind.
fn checked_feedback(
    blocks: &[LearningAssetBlock],
    feedback: schema::RecallFeedback,
) -> RecallFeedback {
    let mut counts = [0usize; 3];
    let points = feedback
        .points
        .into_iter()
        .filter_map(|point| {
            let (index, cap) = match point.kind {
                RecallPointKind::Covered => (0, MAX_COVERED_POINTS),
                RecallPointKind::Missed => (1, MAX_MISSED_POINTS),
                RecallPointKind::Incorrect => (2, MAX_INCORRECT_POINTS),
            };
            let text = point.point.trim();
            let too_long = point.quote.split_whitespace().count() > MAX_QUOTE_WORDS;
            if text.is_empty() || too_long || counts[index] == cap {
                return None;
            }
            let position = locate_quote(blocks, &point.quote)?;
            counts[index] += 1;
            Some(RecallFeedbackPoint {
                kind: point.kind,
                point: text.to_string(),
                quote: point.quote.trim().to_string(),
                position,
            })
        })
        .collect();
    RecallFeedback {
        summary: feedback.summary.trim().to_string(),
        points,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::elements::value_objects::reading_position::ReadingPosition;

    fn blocks() -> Vec<LearningAssetBlock> {
        vec![
            LearningAssetBlock {
                is_horizontal_rule: false,
                position: ReadingPosition { split: 1, block: 0 },
                heading_level: Some(2),
                text: "The forgetting curve".to_string(),
            },
            LearningAssetBlock {
                is_horizontal_rule: false,
                position: ReadingPosition { split: 1, block: 1 },
                heading_level: None,
                text: "He served as his own and only subject.".to_string(),
            },
        ]
    }

    fn point(kind: RecallPointKind, quote: &str) -> schema::RecallFeedbackPoint {
        schema::RecallFeedbackPoint {
            kind,
            point: "A point.".to_string(),
            quote: quote.to_string(),
        }
    }

    #[test]
    fn checked_feedback_quote_not_in_section_drops_point() {
        // Arrange

        let feedback = schema::RecallFeedback {
            summary: " Good start. ".to_string(),
            points: vec![
                point(RecallPointKind::Incorrect, "his own and only subject"),
                point(RecallPointKind::Missed, "he tested many students"),
            ],
        };

        // Act

        let actual = checked_feedback(&blocks(), feedback);

        // Assert

        assert_eq!("Good start.", actual.summary);
        assert_eq!(1, actual.points.len());
        assert_eq!(RecallPointKind::Incorrect, actual.points[0].kind);
        assert_eq!(
            ReadingPosition { split: 1, block: 1 },
            actual.points[0].position
        );
    }

    #[test]
    fn checked_feedback_more_covered_points_than_cap_keeps_first_ones() {
        // Arrange

        let feedback = schema::RecallFeedback {
            summary: String::new(),
            points: (0..5)
                .map(|_| point(RecallPointKind::Covered, "his own and only subject"))
                .collect(),
        };

        // Act

        let actual = checked_feedback(&blocks(), feedback);

        // Assert

        assert_eq!(MAX_COVERED_POINTS, actual.points.len());
    }

    #[test]
    fn checked_feedback_quote_longer_than_cap_drops_point() {
        // Arrange

        let mut blocks = blocks();
        let long_text = "word ".repeat(MAX_QUOTE_WORDS + 1);
        blocks[1].text = long_text.clone();
        let feedback = schema::RecallFeedback {
            summary: String::new(),
            points: vec![point(RecallPointKind::Missed, &long_text)],
        };

        // Act

        let actual = checked_feedback(&blocks, feedback);

        // Assert

        assert!(actual.points.is_empty());
    }

    #[test]
    fn earlier_tries_prompt_try_with_feedback_lists_its_points() {
        // Arrange

        let tries = vec![EarlierRecallTryDto {
            answer: "He tested himself.".to_string(),
            feedback: Some(RecallFeedback {
                summary: "Good start.".to_string(),
                points: vec![RecallFeedbackPoint {
                    kind: RecallPointKind::Missed,
                    point: "He measured memory by savings.".to_string(),
                    quote: "he measured savings".to_string(),
                    position: ReadingPosition { split: 1, block: 1 },
                }],
            }),
        }];

        // Act

        let actual = earlier_tries_prompt(&tries);

        // Assert

        assert!(actual.contains("<recall>\nHe tested himself.\n</recall>"));
        assert!(actual.contains("- missed: He measured memory by savings.\n"));
        assert!(!actual.contains("he measured savings"));
    }

    #[test]
    fn earlier_tries_prompt_no_tries_returns_empty() {
        // Arrange

        let tries: Vec<EarlierRecallTryDto> = Vec::new();

        // Act

        let actual = earlier_tries_prompt(&tries);

        // Assert

        assert!(actual.is_empty());
    }

    #[test]
    fn section_prompt_long_section_is_cut_short() {
        // Arrange

        let long = vec![LearningAssetBlock {
            is_horizontal_rule: false,
            position: ReadingPosition { split: 1, block: 0 },
            heading_level: None,
            text: "a".repeat(MAX_SECTION_CHARS + 10),
        }];

        // Act

        let actual = section_prompt("Title", &long);

        // Assert

        assert!(actual.contains(" […]"));
        assert!(actual.len() < MAX_SECTION_CHARS + 100);
    }
}
