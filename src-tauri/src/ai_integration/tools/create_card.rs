use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ai_integration::tools::app_tool::AppTool;
use crate::ai_integration::tools::card_tool::{
    CardCreator, CardOutput, CardToolError, card_approval_markdown, card_created_markdown,
    validate_sides,
};
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;

const DESCRIPTION: &str = "\
Creates a spaced-repetition card with a front (question) and a back (answer). \
Use it for what a question tests best: a why, a how, a contrast, or an exact form \
asked for by its purpose. For a term, name or number within a sentence, use \
`create_cloze_card`. \
Follow the card-writing guidelines in your instructions.

**Card types** (a toolbox, not a quota — pick the one that best fits each idea, \
and never put the type's name on the card):
- Fact: a definition or property that needs a question to ask for it.
- Relationship: how two concepts connect — actively look for these.
- Process: a genuine sequence or workflow (not just a list), e.g. A → B → C.
- Mechanism: why or how something produces an effect.
- Contrast: distinguishing two concepts that are easily confused.
- Reconstruction: regenerating a valuable multi-part argument or model from a \
cue. Use sparingly.
- Misconception: contrasting a genuinely plausible wrong model with the correct \
one, e.g. \"Was X built for A or B?\" or \"Under what condition is Y true?\". \
Don't default to yes/no questions whose answer is always \"No\", and never \
invent straw-man misconceptions.";

#[derive(Deserialize, Debug, Clone, Serialize, schemars::JsonSchema)]
pub struct CreateCardArgs {
    #[schemars(description = "The question, shown on the front of the card.")]
    pub front: String,
    #[schemars(description = "The answer, shown on the back of the card.")]
    pub back: String,
}

pub struct CreateCard {
    creator: CardCreator,
}

impl CreateCard {
    pub(in crate::ai_integration) fn new(creator: CardCreator) -> Self {
        Self { creator }
    }
}

impl Tool for CreateCard {
    const NAME: &'static str = "create_card";

    type Error = CardToolError;
    type Args = CreateCardArgs;
    type Output = CardOutput;

    fn description(&self) -> String {
        DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(CreateCardArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let (front, back) = tokio::try_join!(
            self.creator.to_lexical(&args.front),
            self.creator.to_lexical(&args.back),
        )?;
        self.creator.create(CardContent::basic(front, back)).await
    }
}

impl AppTool for CreateCard {
    const REQUIRES_APPROVAL: bool = true;

    fn validate(args: &Self::Args) -> Result<(), String> {
        validate_sides(&args.front, &args.back)
    }

    fn location(&self, _args: &Self::Args) -> Option<ElementId> {
        self.creator.parent()
    }

    fn approval_markdown(&self, args: &Self::Args) -> Option<String> {
        Some(card_approval_markdown(&args.front, &args.back))
    }

    fn approved_markdown(&self, _args: &Self::Args, output: &Self::Output) -> Option<String> {
        Some(card_created_markdown(output))
    }
}

#[cfg(test)]
pub(super) mod tests {
    use std::sync::Arc;

    use async_trait::async_trait;
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use crate::{
        bibliographical_sources::{
            entities::bibliographical_source::BibliographicalSource,
            repositories::bibliographical_source_repository::BibliographicalSourceRepository,
            value_objects::bibliographical_source_type::BibliographicalSourceType,
        },
        elements::{
            repositories::{
                card_repository::CardRepository, extract_repository::ExtractRepository,
                folder_repository::FolderRepository,
                learning_asset_repository::LearningAssetRepository,
                meta_repository::MetaRepository,
            },
            services::implementations::{
                default_element_creation_service::DefaultElementCreationService,
                default_element_index_service::DefaultElementIndexService,
                default_priority_service::DefaultPriorityService,
            },
            services::{
                element_index_service::ElementIndexService, priority_service::PriorityService,
            },
        },
        infrastructure::repositories::sqlite::{
            sqlite_bibliographical_source_repository::SqliteBibliographicalSourceRepository,
            sqlite_card_repository::SqliteCardRepository,
            sqlite_card_review_repository::SqliteCardReviewRepository,
            sqlite_extract_repository::SqliteExtractRepository,
            sqlite_folder_repository::SqliteFolderRepository,
            sqlite_learning_asset_repository::SqliteLearningAssetRepository,
            sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository,
            sqlite_meta_repository::SqliteMetaRepository,
            sqlite_study_profile_repository::SqliteStudyProfileRepository,
        },
        study::{
            repositories::{
                card_review_repository::CardReviewRepository,
                learning_asset_review_repository::LearningAssetReviewRepository,
                study_profile_repository::StudyProfileRepository,
            },
            services::{
                implementations::default_profile_resolution_service::DefaultProfileResolutionService,
                profile_resolution_service::ProfileResolutionService,
            },
        },
        test_utils::create_test_injector,
    };

    use crate::ai_integration::tools::element_reference::element_reference;
    use crate::common::services::lexical_json_converter::{
        LexicalJsonConverter, LexicalJsonConverterError,
    };
    use crate::elements::dto::create_meta_dto::CreateMetaDto;
    use crate::elements::services::element_creation_service::ElementCreationService;
    use crate::elements::value_objects::origin::Origin;

    use super::*;

    /// Echoes the Markdown back in place of the frontend conversion, so tests can assert on the Markdown
    /// this tool produces.
    pub(in crate::ai_integration::tools) struct EchoLexicalJsonConverter;

    #[async_trait]
    impl LexicalJsonConverter for EchoLexicalJsonConverter {
        async fn convert_markdown(
            &self,
            markdown: &str,
        ) -> Result<String, LexicalJsonConverterError> {
            Ok(markdown.to_string())
        }
    }

    pub(in crate::ai_integration::tools) async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;

        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn BibliographicalSourceRepository,
            SqliteBibliographicalSourceRepository
        );
        register_scope!(
            injector,
            dyn ElementIndexService,
            DefaultElementIndexService
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn LearningAssetReviewRepository,
            SqliteLearningAssetReviewRepository
        );
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(
            injector,
            dyn ProfileResolutionService,
            DefaultProfileResolutionService
        );
        register_scope!(
            injector,
            dyn ElementCreationService,
            DefaultElementCreationService
        );

        injector
    }

    #[tokio::test]
    async fn approval_markdown_no_parent_showed_front_and_back() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_creation_service = scope.resolve::<dyn ElementCreationService>().await;
        let tool = CreateCard::new(CardCreator::new(
            element_creation_service,
            Arc::new(EchoLexicalJsonConverter),
            None,
        ));

        // Act

        let actual = tool.approval_markdown(&CreateCardArgs {
            front: "Q".to_string(),
            back: "A".to_string(),
        });

        // Assert

        assert_eq!(
            Some(
                "<approval-field data-label=\"Front\" data-name=\"front\">Q</approval-field>\n\n\
                 <approval-field data-label=\"Back\" data-name=\"back\">A</approval-field>"
                    .to_string()
            ),
            actual
        );
    }

    #[tokio::test]
    async fn location_with_parent_returned_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_creation_service = scope.resolve::<dyn ElementCreationService>().await;
        let parent = ElementId::Folder(Uuid::new_v4());
        let tool = CreateCard::new(CardCreator::new(
            element_creation_service,
            Arc::new(EchoLexicalJsonConverter),
            Some(parent),
        ));

        // Act

        let actual = tool.location(&CreateCardArgs {
            front: "Q".to_string(),
            back: "A".to_string(),
        });

        // Assert

        assert_eq!(Some(parent), actual);
    }

    #[tokio::test]
    async fn approved_markdown_created_card_referenced_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_creation_service = scope.resolve::<dyn ElementCreationService>().await;
        let tool = CreateCard::new(CardCreator::new(
            element_creation_service,
            Arc::new(EchoLexicalJsonConverter),
            None,
        ));
        let card_id = Uuid::new_v4();

        // Act

        let actual = tool.approved_markdown(
            &CreateCardArgs {
                front: "Q".to_string(),
                back: "A".to_string(),
            },
            &CardOutput { card_id },
        );

        // Assert

        assert_eq!(
            Some(format!(
                "Created {}",
                element_reference(ElementId::Card(card_id))
            )),
            actual
        );
    }

    #[tokio::test]
    async fn call_plain_front_and_back_created_card_with_markdown_content() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_creation_service = scope.resolve::<dyn ElementCreationService>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;

        let tool = CreateCard::new(CardCreator::new(
            element_creation_service,
            Arc::new(EchoLexicalJsonConverter),
            None,
        ));

        // Act

        let actual = tool
            .call(
                &mut ToolContext::default(),
                CreateCardArgs {
                    front: "What is the capital of France?".to_string(),
                    back: "Paris".to_string(),
                },
            )
            .await
            .unwrap();

        // Assert

        let cards = card_repository.get_all().await.unwrap();
        assert_eq!(1, cards.len());
        assert_eq!(cards[0].meta.element_id.id(), actual.card_id);
        assert_eq!(
            CardContent::basic("What is the capital of France?", "Paris"),
            cards[0].content
        );
    }

    #[tokio::test]
    async fn call_inherited_origin_copies_parent_lineage_and_bibliographical_source() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let element_creation_service = scope.resolve::<dyn ElementCreationService>().await;
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;
        let bibliographical_source_repository =
            scope.resolve::<dyn BibliographicalSourceRepository>().await;

        let bibliographical_source_id = Uuid::new_v4();
        let now = chrono::Utc::now();
        bibliographical_source_repository
            .create(&BibliographicalSource {
                id: bibliographical_source_id,
                title: "Test source".to_string(),
                authors: None,
                publication_date: None,
                source_type: BibliographicalSourceType::File,
                location: None,
                created_at: now,
                modified_at: now,
            })
            .await
            .unwrap();
        element_creation_service
            .create_folder(crate::elements::dto::create_folder_dto::CreateFolderDto {
                id: uuid::Uuid::new_v4(),
                meta: CreateMetaDto {
                    name: Some("Parent folder".to_string()),
                    parent: None,
                    origin: Origin::Custom {
                        derived_from: None,
                        bibliographical_source_id: Some(bibliographical_source_id),
                    },
                },
                tags: None,
            })
            .await
            .unwrap();
        let parent = folder_repository.get_all().await.unwrap().remove(0);
        let parent_id = parent.meta.element_id;

        let tool = CreateCard::new(CardCreator::new(
            element_creation_service,
            Arc::new(EchoLexicalJsonConverter),
            Some(parent_id),
        ));

        // Act

        tool.call(
            &mut ToolContext::default(),
            CreateCardArgs {
                front: "What is the capital of France?".to_string(),
                back: "Paris".to_string(),
            },
        )
        .await
        .unwrap();

        // Assert

        let cards = card_repository.get_all().await.unwrap();
        assert_eq!(1, cards.len());
        assert_eq!(Some(parent_id), cards[0].meta.derived_from);
        assert_eq!(
            Some(bibliographical_source_id),
            cards[0].meta.bibliographical_source_id
        );
    }
}
