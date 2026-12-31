use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::ai_integration::clients::antigravity::agent::AntigravityAgent;
use crate::ai_integration::dto::stream_ai_request_dto::ViewedBlocks;
use crate::ai_integration::entities::message::Message;
use crate::ai_integration::prompts::preamble;
use crate::ai_integration::services::agent_provider::{
    AgentProvider, AgentProviderError, AppAgent,
};
use crate::ai_integration::services::ai_client_provider::AiClientProvider;
use crate::ai_integration::services::ai_client_provider::ChatClient;
use crate::ai_integration::services::chat_agent::ChatAgent;
use crate::ai_integration::services::element_reader::ElementReader;
use crate::ai_integration::services::tools_provider::ToolsProvider;
use crate::ai_integration::tools::element_reference::element_reference;
use crate::ai_integration::utils::open_element_context::{
    MAX_EXISTING_CARDS, existing_cards_context, new_cards_context, open_card_context,
    unseen_content_context,
};
use crate::bibliographical_sources::services::bibliographical_source_service::BibliographicalSourceService;
use crate::common::repository_error::RepositoryError;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::value_objects::element_id::ElementId;

const DEFAULT_MAX_TURN: usize = 16;

#[derive(ScopeInjectable)]
pub struct DefaultAgentProvider {
    ai_client_provider: Arc<dyn AiClientProvider>,
    card_repository: Arc<dyn CardRepository>,
    meta_repository: Arc<dyn MetaRepository>,
    bibliographical_source_service: Arc<dyn BibliographicalSourceService>,
    tools_provider: Arc<dyn ToolsProvider>,
    element_reader: Arc<dyn ElementReader>,
}

impl DefaultAgentProvider {
    /// The preamble's "**Context:**": the open element's name, a card's content or how the model can see
    /// another element's, its source's title and authors, and where new cards go; snippets travel with their message instead.
    async fn build_context(
        &self,
        element_id: Option<ElementId>,
        viewed_blocks: Option<ViewedBlocks>,
    ) -> Result<String, AgentProviderError> {
        let mut lines = Vec::new();

        if let Some(element_id) = element_id {
            let meta = self.meta_repository.get_by_id(element_id.id()).await?;
            lines.push(format!(
                "- The user is currently viewing a {} named \"{}\" ({}).",
                element_id.element_name(),
                meta.name,
                element_reference(element_id)
            ));
            let open_card = match element_id {
                ElementId::Card(id) => {
                    open_card_context(&self.card_repository.get_by_id(id).await?.content)
                }
                _ => None,
            };
            if let Some(open_card) = open_card {
                lines.push(open_card);
            } else if !matches!(element_id, ElementId::Folder(_)) {
                // Otherwise it may answer from the name alone; folders have no content to see.
                let place = self
                    .element_reader
                    .get_reading_place(element_id, viewed_blocks)
                    .await?;
                lines.push(unseen_content_context(place));
            }

            // New cards land under the open element, or beside it when it's a card.
            let cards_under = match element_id {
                ElementId::Card(_) => meta.parent,
                other => Some(other),
            };
            lines.push(match cards_under {
                Some(parent) if parent != element_id => {
                    // A sync can bring a card before its parent, which mustn't stop the chat.
                    let name = match self.meta_repository.get_name(parent).await {
                        Ok(name) => Some(name),
                        Err(RepositoryError::NotFound(_)) => None,
                        Err(err) => return Err(err.into()),
                    };
                    new_cards_context(Some((parent, name.as_deref())))
                }
                parent => {
                    new_cards_context(parent.map(|parent| (parent, Some(meta.name.as_str()))))
                }
            });
            // A folder's cards can be about anything, and it has no text to make new ones from.
            if let Some(cards_under) =
                cards_under.filter(|element| !matches!(element, ElementId::Folder(_)))
                && let Some(existing_cards) = self.existing_cards(cards_under, element_id).await?
            {
                lines.push(existing_cards);
            }

            if let Some(bibliographical_source_id) = meta.bibliographical_source_id {
                let source = self
                    .bibliographical_source_service
                    .get_bibliographical_source(bibliographical_source_id)
                    .await?
                    .bibliographical_source;

                let origin = match source.authors {
                    Some(authors) => format!("\"{}\" by {authors}", source.title),
                    None => format!("\"{}\"", source.title),
                };
                lines.push(format!("- The open element originates from {origin}."));
            }
        } else {
            lines.push("- The user has no element open.".to_string());
            lines.push(new_cards_context(None));
        }

        Ok(lines.join("\n"))
    }

    /// The cards already under `ancestor`, but the open one, whose content is shown in full.
    async fn existing_cards(
        &self,
        ancestor: ElementId,
        open_element: ElementId,
    ) -> Result<Option<String>, AgentProviderError> {
        // One more than is listed tells whether there are more, and one for the open card.
        let cards: Vec<_> = self
            .card_repository
            .get_newest_text_cards_under(ancestor.id(), MAX_EXISTING_CARDS as u32 + 2)
            .await?
            .into_iter()
            .filter(|card| card.meta.element_id != open_element)
            .map(|card| card.content)
            .collect();
        Ok(existing_cards_context(&cards))
    }
}

#[async_trait]
impl AgentProvider for DefaultAgentProvider {
    async fn get_agent(
        &self,
        chat_id: Uuid,
        messages: &[Message],
        element_id: Option<ElementId>,
        viewed_blocks: Option<ViewedBlocks>,
    ) -> Result<AppAgent, AgentProviderError> {
        let client = self.ai_client_provider.get_chat_client().await?;
        let model = self.ai_client_provider.get_completion_model_name().await?;
        let context = self.build_context(element_id, viewed_blocks).await?;
        let instructions = preamble(Some(&context));

        let tools_context = self
            .tools_provider
            .capture_context(chat_id, element_id)
            .await?;
        let (tool_server, approval_hook) = self
            .tools_provider
            .get_tools(&tools_context)
            .await?
            .into_agent_tools(messages);

        let agent = match client {
            ChatClient::Model(client) => ChatAgent::Rig(
                client
                    .agent(&model)
                    .name("Amber Tutor")
                    .default_max_turns(DEFAULT_MAX_TURN)
                    .preamble(&instructions)
                    .tool_server_handle(tool_server)
                    .build(),
            ),
            ChatClient::Antigravity(program) => ChatAgent::Antigravity(AntigravityAgent {
                program,
                model,
                instructions,
                tools: tool_server.toolset(),
            }),
        };
        Ok(AppAgent {
            agent,
            approval_hook,
            tools_context,
        })
    }
}

#[cfg(test)]
pub mod tests {
    use crate::ai_integration::tools::update_card::tests::RecordingContentService;
    use crate::elements::services::element_content_service::ElementContentService;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository;
    use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
    use crate::study::services::element_status_service::ElementStatusService;
    use crate::study::services::implementations::default_element_status_service::DefaultElementStatusService;
    use crate::study::services::implementations::default_learning_asset_scheduling_service::DefaultLearningAssetSchedulingService;
    use crate::study::services::implementations::default_leech_service::DefaultLeechService;
    use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingService;
    use crate::study::services::leech_service::LeechService;
    use std::sync::atomic::{AtomicBool, Ordering};

    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};
    use rig::message::{AssistantContent, Message as RigMessage};
    use tokio::sync::Mutex;
    use uuid::Uuid;

    use crate::{
        ai_integration::{
            ai_state::AiState,
            clients::mock_client::MockClient,
            entities::message::{DocumentContent, Message, MessageContent},
            services::implementations::default_ai_client_provider::DefaultAiClientProvider,
        },
        bibliographical_sources::{
            repositories::bibliographical_source_repository::BibliographicalSourceRepository,
            services::implementations::default_bibliographical_source_service::DefaultBibliographicalSourceService,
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
            value_objects::meta::Meta,
        },
        infrastructure::repositories::{
            disk::disk_settings_repository::DiskSettingsRepository,
            sqlite::{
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
        },
        settings::{
            entities::settings::Settings, repositories::settings_repository::SettingsRepository,
            value_objects::settings_profile::SettingsProfile,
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
        test_utils::{create_temp_directory, create_test_injector},
    };

    use crate::ai_integration::services::implementations::default_tools_provider::DefaultToolsProvider;
    use crate::common::services::lexical_json_converter::{
        LexicalJsonConverter, LexicalJsonConverterError,
    };
    use crate::elements::services::element_creation_service::ElementCreationService;

    use super::*;
    use crate::ai_integration::repositories::ai_document_repository::AiDocumentRepository;
    use crate::ai_integration::services::document_search_service::DocumentSearchService;
    use crate::ai_integration::services::implementations::default_document_search_service::DefaultDocumentSearchService;
    use crate::elements::entities::card::Card;
    use crate::elements::entities::extract::Extract;
    use crate::elements::value_objects::card_content::CardContent;
    use crate::infrastructure::repositories::sqlite::sqlite_ai_document_repository::SqliteAiDocumentRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_content_search_repository::SqliteContentSearchRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_saved_query_repository::SqliteSavedQueryRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_search_repository::SqliteSearchRepository;
    use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;
    use crate::search::repositories::content_search_repository::ContentSearchRepository;
    use crate::search::repositories::search_repository::SearchRepository;
    use crate::search::services::content_search_service::ContentSearchService;
    use crate::search::services::implementations::default_content_search_service::DefaultContentSearchService;
    use crate::search::services::implementations::default_search_service::DefaultSearchService;
    use crate::search::services::search_service::SearchService;

    struct MockLexicalJsonConverter;

    #[async_trait]
    impl LexicalJsonConverter for MockLexicalJsonConverter {
        async fn convert_markdown(
            &self,
            markdown: &str,
        ) -> Result<String, LexicalJsonConverterError> {
            Ok(markdown.to_string())
        }
    }

    async fn initialize_test_injector(mock_client: MockClient) -> Injector {
        let mut injector = create_test_injector().await;

        let mut settings = Settings::new(create_temp_directory().await, SettingsProfile::Default);
        settings.enable_ai = true;

        injector.register_singleton(Arc::new(Mutex::new(settings)));
        injector.register_singleton(Arc::new(mock_client));
        injector.register_singleton(Arc::new(AiState::default()));
        injector.register_singleton::<dyn LexicalJsonConverter>(Arc::new(MockLexicalJsonConverter));

        register_scope!(injector, dyn SettingsRepository, DiskSettingsRepository);
        register_scope!(injector, dyn AiClientProvider, DefaultAiClientProvider);
        register_scope!(
            injector,
            dyn AiDocumentRepository,
            SqliteAiDocumentRepository
        );
        register_scope!(
            injector,
            dyn DocumentSearchService,
            DefaultDocumentSearchService
        );
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn BibliographicalSourceRepository,
            SqliteBibliographicalSourceRepository
        );
        register_scope!(
            injector,
            dyn BibliographicalSourceService,
            DefaultBibliographicalSourceService
        );
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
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
        register_scope!(
            injector,
            dyn LearningAssetReviewLogRepository,
            SqliteLearningAssetReviewLogRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetSchedulingService,
            DefaultLearningAssetSchedulingService
        );
        register_scope!(
            injector,
            dyn ContentSearchRepository,
            SqliteContentSearchRepository
        );
        register_scope!(
            injector,
            dyn SavedQueryRepository,
            SqliteSavedQueryRepository
        );
        register_scope!(injector, dyn SearchRepository, SqliteSearchRepository);
        register_scope!(injector, dyn SearchService, DefaultSearchService);
        register_scope!(
            injector,
            dyn ContentSearchService,
            DefaultContentSearchService
        );
        // The update tools are only offered for an open card, which these chats don't have.
        injector.register_singleton::<dyn ElementContentService>(Arc::new(
            RecordingContentService(Arc::default()),
        ));
        register_scope!(
            injector,
            dyn ElementStatusService,
            DefaultElementStatusService
        );
        register_scope!(injector, dyn LeechService, DefaultLeechService);
        register_scope!(injector, dyn ToolsProvider, DefaultToolsProvider);
        register_scope!(
            injector,
            dyn crate::image_occlusion::repositories::image_occlusion_repository::ImageOcclusionRepository,
            crate::infrastructure::repositories::sqlite::sqlite_image_occlusion_repository::SqliteImageOcclusionRepository
        );
        register_scope!(
            injector,
            dyn crate::ai_integration::services::element_reader::ElementReader,
            crate::ai_integration::services::implementations::default_element_reader::DefaultElementReader
        );
        register_scope!(injector, dyn AgentProvider, DefaultAgentProvider);

        injector
    }

    fn mock_response_with_text(text: &str) -> Vec<AssistantContent> {
        vec![AssistantContent::text(text)]
    }

    #[tokio::test]
    pub async fn get_agent_no_document_messages_only_added_card_and_library_tools() {
        // Arrange

        let only_card_tools_sent = Arc::new(AtomicBool::new(false));
        let only_card_tools_sent_clone = only_card_tools_sent.clone();

        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(move |request| {
                only_card_tools_sent_clone.store(
                    request.tools.len() == 4
                        && request
                            .tools
                            .iter()
                            .any(|tool| tool.name == "search_library")
                        && request.tools.iter().any(|tool| tool.name == "create_card")
                        && request
                            .tools
                            .iter()
                            .any(|tool| tool.name == "create_cloze_card"),
                    Ordering::Relaxed,
                );
                mock_response_with_text("Answer")
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AgentProvider>().await;

        let messages = vec![Message::new(
            None,
            Uuid::new_v4(),
            MessageContent::Human("Hello".to_string()),
        )];

        // Act

        let agent = service
            .get_agent(Uuid::new_v4(), &messages, None, None)
            .await
            .unwrap();
        agent.agent.rig().prompt("Hello").await.unwrap();

        // Assert

        assert!(only_card_tools_sent.load(Ordering::Relaxed));
    }

    #[tokio::test]
    pub async fn get_agent_open_extract_added_finish_extract_tool() {
        // Arrange

        let mark_tool_sent = Arc::new(AtomicBool::new(false));
        let mark_tool_sent_clone = mark_tool_sent.clone();
        let element_id = ElementId::Extract(Uuid::new_v4());

        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(move |request| {
                mark_tool_sent_clone.store(
                    request
                        .tools
                        .iter()
                        .any(|tool| tool.name == "finish_extract"),
                    Ordering::Relaxed,
                );
                mock_response_with_text("Answer")
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        scope
            .resolve::<dyn ExtractRepository>()
            .await
            .create(Extract {
                meta: make_meta(element_id, None),
                content: String::new().into(),
                interval_multiplier: 1.2,
            })
            .await
            .unwrap();
        let service = scope.resolve::<dyn AgentProvider>().await;

        // Act

        let agent = service
            .get_agent(Uuid::new_v4(), &[], Some(element_id), None)
            .await
            .unwrap();
        agent.agent.rig().prompt("Hello").await.unwrap();

        // Assert

        assert!(mark_tool_sent.load(Ordering::Relaxed));
        assert!(
            agent
                .approval_hook
                .awaits_approval("finish_extract", &serde_json::json!({}))
        );
    }

    #[tokio::test]
    pub async fn get_agent_has_document_message_added_search_tool() {
        // Arrange

        let search_tool_sent = Arc::new(AtomicBool::new(false));
        let search_tool_sent_clone = search_tool_sent.clone();

        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(move |request| {
                search_tool_sent_clone.store(
                    request.tools.len() == 5
                        && request
                            .tools
                            .iter()
                            .any(|tool| tool.name == "search_documents")
                        && request.tools.iter().any(|tool| tool.name == "create_card"),
                    Ordering::Relaxed,
                );
                mock_response_with_text("Answer")
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AgentProvider>().await;

        let messages = vec![Message::new(
            None,
            Uuid::new_v4(),
            MessageContent::Document(DocumentContent {
                file_name: "file.pdf".to_string(),
            }),
        )];

        // Act

        let agent = service
            .get_agent(Uuid::new_v4(), &messages, None, None)
            .await
            .unwrap();
        agent.agent.rig().prompt("Hello").await.unwrap();

        // Assert

        assert!(search_tool_sent.load(Ordering::Relaxed));
    }

    #[tokio::test]
    pub async fn get_agent_has_document_message_required_approval_only_for_tools_declaring_it() {
        // Arrange

        let mock_client = MockClient {
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AgentProvider>().await;

        let messages = vec![Message::new(
            None,
            Uuid::new_v4(),
            MessageContent::Document(DocumentContent {
                file_name: "file.pdf".to_string(),
            }),
        )];

        // Act

        let agent = service
            .get_agent(Uuid::new_v4(), &messages, None, None)
            .await
            .unwrap();

        // Assert

        assert!(agent.approval_hook.awaits_approval(
            "create_card",
            &serde_json::json!({ "front": "Q", "back": "A" })
        ));
        assert!(!agent.approval_hook.awaits_approval(
            "search_documents",
            &serde_json::json!({ "query": "q", "maxResults": 5 })
        ));
    }

    fn make_meta(id: ElementId, bibliographical_source_id: Option<Uuid>) -> Meta {
        Meta {
            element_id: id,
            name: "My Learning Asset".into(),
            name_source: NameSource::Manual,
            suspended: false,
            parent: None,
            position: FractionalIndex::default(),
            priority: FractionalIndex::default(),
            derived_from: None,
            study_profile_id: None,
            bibliographical_source_id,
            created_at: Utc::now(),
            modified_at: Utc::now(),
        }
    }

    #[tokio::test]
    pub async fn get_agent_no_element_id_said_new_cards_go_at_the_top_level() {
        // Arrange

        let preamble_has_context = Arc::new(AtomicBool::new(false));
        let preamble_has_context_clone = preamble_has_context.clone();

        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(move |request| {
                let has_context = request.chat_history.iter().map(Arc::as_ref).any(|message| {
                    matches!(
                        message,
                        RigMessage::System { content } if content.contains("New cards go at the top level")
                    )
                });
                preamble_has_context_clone.store(has_context, Ordering::Relaxed);
                mock_response_with_text("Answer")
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AgentProvider>().await;

        // Act

        let agent = service
            .get_agent(Uuid::new_v4(), &[], None, None)
            .await
            .unwrap();
        agent.agent.rig().prompt("Hello").await.unwrap();

        // Assert

        assert!(preamble_has_context.load(Ordering::Relaxed));
    }

    #[tokio::test]
    pub async fn get_agent_with_element_id_added_element_reference_and_origin_to_preamble() {
        // Arrange

        let found_context = Arc::new(AtomicBool::new(false));
        let found_context_clone = found_context.clone();
        let element_id = ElementId::LearningAsset(Uuid::new_v4());
        let reference = element_reference(element_id);

        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(move |request| {
                let has_context = request.chat_history.iter().map(Arc::as_ref).any(|message| {
                    matches!(
                        message,
                        RigMessage::System { content }
                            if content.contains("My Learning Asset")
                                && content.contains(&reference)
                                && content.contains("My Book")
                                && content.contains("Jane Doe")
                    )
                });
                found_context_clone.store(has_context, Ordering::Relaxed);
                mock_response_with_text("Answer")
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let bibliographical_source_service =
            scope.resolve::<dyn BibliographicalSourceService>().await;

        let bibliographical_source = bibliographical_source_service
            .create_or_reuse_bibliographical_source(
                crate::bibliographical_sources::services::bibliographical_source_service::BibliographicalSourceFields {
                    title: "My Book".into(),
                    authors: Some("Jane Doe".into()),
                    publication_date: None,
                    source_type:
                        crate::bibliographical_sources::value_objects::bibliographical_source_type::BibliographicalSourceType::File,
                    location: None,
                },
            )
            .await
            .unwrap();

        meta_repository
            .create_meta(&make_meta(element_id, Some(bibliographical_source.id)))
            .await
            .unwrap();

        let service = scope.resolve::<dyn AgentProvider>().await;

        // Act

        let agent = service
            .get_agent(Uuid::new_v4(), &[], Some(element_id), None)
            .await
            .unwrap();
        agent.agent.rig().prompt("Hello").await.unwrap();

        // Assert

        assert!(found_context.load(Ordering::Relaxed));
    }
    /// The system messages the agent sends for one prompt with `element_id` open, once `create` made it.
    async fn system_text_for(
        element_id: ElementId,
        create: impl AsyncFnOnce(&injector::injector_scope::InjectorScope<'_>),
    ) -> String {
        let system_text = Arc::new(std::sync::Mutex::new(String::new()));
        let system_text_clone = system_text.clone();
        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(move |request| {
                let text: String = request
                    .chat_history
                    .iter()
                    .filter_map(|message| match message.as_ref() {
                        RigMessage::System { content } => Some(content.clone()),
                        _ => None,
                    })
                    .collect();
                *system_text_clone.lock().unwrap() = text;
                mock_response_with_text("Answer")
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client).await;
        let scope = injector.start_scope();
        create(&scope).await;
        let service = scope.resolve::<dyn AgentProvider>().await;

        let agent = service
            .get_agent(Uuid::new_v4(), &[], Some(element_id), None)
            .await
            .unwrap();
        agent.agent.rig().prompt("Hello").await.unwrap();

        system_text.lock().unwrap().clone()
    }

    #[tokio::test]
    pub async fn get_agent_open_element_with_text_said_it_can_be_read() {
        // Arrange

        let element_id = ElementId::Extract(Uuid::new_v4());

        // Act

        let actual = system_text_for(element_id, async |scope| {
            scope
                .resolve::<dyn ExtractRepository>()
                .await
                .create(Extract {
                    meta: make_meta(element_id, None),
                    content: r#"{"root":{"children":[{"type":"paragraph","children":[]}]}}"#
                        .to_string()
                        .into(),
                    interval_multiplier: 1.2,
                })
                .await
                .unwrap();
        })
        .await;

        // Assert

        assert!(actual.contains("Its content isn't shown here"));
        assert!(actual.contains("1 block long"));
    }

    #[tokio::test]
    pub async fn get_agent_open_card_added_its_content_to_preamble() {
        // Arrange

        let element_id = ElementId::Card(Uuid::new_v4());
        let document = |text: &str| {
            format!(
                r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
            )
        };

        // Act

        let actual = system_text_for(element_id, async |scope| {
            scope
                .resolve::<dyn CardRepository>()
                .await
                .create(Card {
                    meta: make_meta(element_id, None),
                    content: CardContent::basic(document("Question"), document("Answer")),
                })
                .await
                .unwrap();
        })
        .await;

        // Assert

        assert!(actual.contains("Front:\nQuestion\n\nBack:\nAnswer"));
        assert!(!actual.contains("You can't see its content"));
    }

    #[tokio::test]
    pub async fn get_agent_open_card_listed_the_other_cards_beside_it() {
        // Arrange

        let extract = ElementId::Extract(Uuid::new_v4());
        let element_id = ElementId::Card(Uuid::new_v4());
        let document = |text: &str| {
            format!(
                r#"{{"root":{{"children":[{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}]}}}}"#
            )
        };

        // Act

        let actual = system_text_for(element_id, async |scope| {
            scope
                .resolve::<dyn MetaRepository>()
                .await
                .create_meta(&make_meta(extract, None))
                .await
                .unwrap();
            let cards = scope.resolve::<dyn CardRepository>().await;
            for (id, question) in [
                (element_id, "Open"),
                (ElementId::Card(Uuid::new_v4()), "Other"),
            ] {
                cards
                    .create(Card {
                        meta: Meta {
                            parent: Some(extract),
                            ..make_meta(id, None)
                        },
                        content: CardContent::basic(document(question), document("Answer")),
                    })
                    .await
                    .unwrap();
            }
        })
        .await;

        // Assert

        assert!(actual.contains(&format!(
            "New cards go in the extract named \"My Learning Asset\" ({}).",
            element_reference(extract)
        )));
        assert!(actual.contains("<existing_cards>\n- Other → Answer\n</existing_cards>"));
    }

    #[tokio::test]
    pub async fn get_agent_open_card_with_missing_parent_left_out_the_parents_name() {
        // Arrange

        let extract = ElementId::Extract(Uuid::new_v4());
        let element_id = ElementId::Card(Uuid::new_v4());

        // Act

        let actual = system_text_for(element_id, async |scope| {
            scope
                .resolve::<dyn CardRepository>()
                .await
                .create(Card {
                    meta: Meta {
                        parent: Some(extract),
                        ..make_meta(element_id, None)
                    },
                    content: CardContent::basic(String::new(), String::new()),
                })
                .await
                .unwrap();
        })
        .await;

        // Assert

        assert!(actual.contains(&format!(
            "New cards go in the extract the open card is in ({}).",
            element_reference(extract)
        )));
    }

    #[tokio::test]
    pub async fn get_agent_open_folder_or_card_in_one_left_out_its_cards() {
        // Arrange

        let folder = ElementId::Folder(Uuid::new_v4());
        let open_card = ElementId::Card(Uuid::new_v4());
        let document = r#"{"root":{"children":[{"type":"paragraph","children":[{"type":"text","text":"Question"}]}]}}"#;
        let add_elements = async |scope: &injector::injector_scope::InjectorScope<'_>| {
            scope
                .resolve::<dyn MetaRepository>()
                .await
                .create_meta(&make_meta(folder, None))
                .await
                .unwrap();
            let cards = scope.resolve::<dyn CardRepository>().await;
            for id in [open_card, ElementId::Card(Uuid::new_v4())] {
                cards
                    .create(Card {
                        meta: Meta {
                            parent: Some(folder),
                            ..make_meta(id, None)
                        },
                        content: CardContent::basic(document, document),
                    })
                    .await
                    .unwrap();
            }
        };

        // Act

        let actual = [
            system_text_for(folder, &add_elements).await,
            system_text_for(open_card, &add_elements).await,
        ];

        // Assert

        assert!(actual.iter().all(|text| !text.contains("<existing_cards>")));
    }

    #[tokio::test]
    pub async fn get_agent_open_element_without_text_said_only_attachments_are_visible() {
        // Arrange

        // A learning asset with no splits, like a PDF.
        let element_id = ElementId::LearningAsset(Uuid::new_v4());

        // Act

        let actual = system_text_for(element_id, async |scope| {
            scope
                .resolve::<dyn MetaRepository>()
                .await
                .create_meta(&make_meta(element_id, None))
                .await
                .unwrap();
        })
        .await;

        // Assert

        assert!(actual.contains("You can't see its content, only what the user attaches."));
    }
}
