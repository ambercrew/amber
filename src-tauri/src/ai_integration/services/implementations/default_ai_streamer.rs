use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use rig::message::Message as RigMessage;
use tokio_stream::StreamExt;
use uuid::Uuid;

use crate::ai_integration::ai_state::AiState;
use crate::ai_integration::dto::stream_ai_request_dto::StreamAiRequestDto;
use crate::ai_integration::entities::chat::Chat;
use crate::ai_integration::entities::context_snippet::{ContextSnippet, group_snippets_by_message};
use crate::ai_integration::entities::message::{Message, MessageContent, ToolApproval};
use crate::ai_integration::entities::message_picture::MessagePicture;
use crate::ai_integration::repositories::ai_repository::AiRepository;
use crate::ai_integration::services::agent_provider::{AgentProvider, AppAgent};
use crate::ai_integration::services::ai_streamer::{
    AiStreamer, AiStreamerError, OnEventCallback, StreamLlmResponseEvent,
};
use crate::ai_integration::services::tool_approval_resolver::ToolApprovalResolver;
use crate::ai_integration::utils::chat_history::chat_history;
use crate::ai_integration::utils::chat_pictures::{pictures_by_message, without_pictures};
use crate::ai_integration::value_objects::chat_event::ChatEvent;
use crate::assets::repositories::asset_repository::AssetRepository;
use crate::database::transaction_manager::TransactionManager;

#[derive(ScopeInjectable)]
pub struct DefaultAiStreamer {
    state: Arc<AiState>,
    ai_repository: Arc<dyn AiRepository>,
    asset_repository: Arc<dyn AssetRepository>,
    agent_provider: Arc<dyn AgentProvider>,
    tool_approval_resolver: Arc<dyn ToolApprovalResolver>,
    transaction_manager: Arc<dyn TransactionManager>,
}

/// The chat a prompt is sent to, as it was before the prompt.
struct PromptedChat {
    id: Uuid,
    messages: Vec<Message>,
    snippets_by_message: HashMap<Uuid, Vec<String>>,
    pictures: Vec<MessagePicture>,
    /// The chat itself when it's new, until it's first saved.
    unsaved: Option<Chat>,
    /// Set when no prompt with text was saved before this one, which it's now titled after.
    retitled: Option<RetitledChat>,
}

struct RetitledChat {
    chat: Chat,
    /// Put back when the prompt fails.
    previous_title: String,
}

#[async_trait]
impl AiStreamer for DefaultAiStreamer {
    async fn stream(
        &self,
        request: StreamAiRequestDto,
        on_event: OnEventCallback,
    ) -> Result<(), AiStreamerError> {
        let _guard = self.state.start_generation().await;

        let PromptedChat {
            id: chat_id,
            messages,
            snippets_by_message,
            pictures: earlier_pictures,
            unsaved: mut unsaved_chat,
            retitled: retitled_chat,
        } = self.open_chat(&request).await?;

        let AppAgent {
            agent,
            mut approval_hook,
            tools_context,
        } = self
            .agent_provider
            .get_agent(
                chat_id,
                &messages,
                request.element_id,
                request.viewed_blocks,
            )
            .await?;

        // Only once the AI is set up, or the user would be left on a chat that's never saved.
        if let Some(chat) = &unsaved_chat {
            on_event(StreamLlmResponseEvent::CreatedChat(chat.clone()))?;
        }

        // Saved before the reply, during which the user may rename the chat.
        if let Some(RetitledChat { chat, .. }) = &retitled_chat {
            self.transaction_manager.save_changes().await?;
            self.ai_repository.upsert_chat(chat).await?;
        }

        let prompt = Message::new(None, chat_id, MessageContent::Human(request.prompt.clone()));
        let prompt_id = prompt.id();
        let mut unsaved_pictures = MessagePicture::of_message(prompt_id, request.pictures.clone());
        let mut pictures_by_message = pictures_by_message(
            &*self.asset_repository,
            [earlier_pictures, unsaved_pictures.clone()].concat(),
        )
        .await?;
        let prompt_message = prompt.clone().into_rig_message(
            &request.context_snippets,
            pictures_by_message.remove(&prompt_id).unwrap_or_default(),
        );

        // Commit before the long LLM round-trip, or this transaction's snapshot goes stale and the writes
        // below hit `SQLITE_BUSY_SNAPSHOT`.
        self.transaction_manager.save_changes().await?;

        // Written by the first `persist`, so a failed turn leaves nothing behind.
        let mut unsaved_messages = vec![prompt];
        let mut reply_text = String::new();
        let mut failed = false;
        let mut called_tools = false;

        let history = chat_history(messages.clone(), &snippets_by_message, pictures_by_message);
        // For a model that refuses pictures, as one in the chat would otherwise fail every prompt after it.
        let mut without_pictures = request_without_pictures(&prompt_message, &history);

        let mut stream = agent.stream(
            prompt_message,
            history,
            self.state.clone(),
            approval_hook.clone(),
        );

        // A running tool may be mid-write, so cancelling only interrupts the wait for the model.
        let mut running_tools = 0usize;
        loop {
            let next = if running_tools > 0 {
                stream.next().await
            } else {
                tokio::select! {
                    next = stream.next() => next,
                    () = self.state.cancelled() => break,
                }
            };
            let Some(item) = next else { break };
            match item {
                Ok(ChatEvent::Text(text)) => {
                    reply_text.push_str(&text);
                    on_event(StreamLlmResponseEvent::InProgress { chat_id, text })?;
                }
                Ok(ChatEvent::ToolCall(mut tool_call)) => {
                    log::info!("Tool call: {:#?}", tool_call);
                    called_tools = true;
                    running_tools += 1;

                    let (name, arguments) = (&tool_call.name, &tool_call.arguments);
                    tool_call.invalid |= approval_hook.is_invalid(name, arguments);
                    tool_call.approval = (!tool_call.invalid
                        && approval_hook.awaits_approval(name, arguments))
                    .then(|| ToolApproval::pending(tools_context.clone()));
                    let message =
                        Message::new(None, chat_id, MessageContent::ToolCall(tool_call.clone()));
                    let message_id = message.id();

                    // What the model wrote before the call stays before it.
                    unsaved_messages.extend(take_text(&mut reply_text, chat_id));
                    unsaved_messages.push(message);
                    self.persist(
                        &mut unsaved_chat,
                        &mut unsaved_messages,
                        &mut unsaved_pictures,
                    )
                    .await?;
                    self.transaction_manager.save_changes().await?;

                    let description = self.tool_approval_resolver.describe(&tool_call).await?;
                    on_event(StreamLlmResponseEvent::ToolCall {
                        chat_id,
                        tool_call: Box::new(tool_call),
                        message_id,
                        tool_location: description.location,
                        approval_markdown: description.approval.map(|markdown| markdown.request),
                    })?;
                }
                Ok(ChatEvent::ToolResult(tool_result)) => {
                    log::info!("Tool result: {:#?}", tool_result);
                    running_tools = running_tools.saturating_sub(1);

                    on_event(StreamLlmResponseEvent::ToolResult {
                        chat_id,
                        tool_result: tool_result.clone(),
                    })?;
                    // Saved at once, as providers refuse a chat with a call left without its result.
                    let message =
                        Message::new(None, chat_id, MessageContent::ToolResult(tool_result));
                    unsaved_messages.push(message);
                    self.persist(
                        &mut unsaved_chat,
                        &mut unsaved_messages,
                        &mut unsaved_pictures,
                    )
                    .await?;
                    self.transaction_manager.save_changes().await?;
                }
                Err(error)
                    if !called_tools
                        && reply_text.is_empty()
                        && error.may_refuse_pictures()
                        && without_pictures.is_some() =>
                {
                    log::warn!("Asking again without pictures, after: {error}");
                    let Some((prompt, history)) = without_pictures.take() else {
                        continue;
                    };
                    on_event(StreamLlmResponseEvent::PicturesRefused { chat_id })?;
                    let again = self
                        .agent_provider
                        .get_agent(
                            chat_id,
                            &messages,
                            request.element_id,
                            request.viewed_blocks,
                        )
                        .await?;
                    self.transaction_manager.save_changes().await?;
                    approval_hook = again.approval_hook;
                    stream = again.agent.stream(
                        prompt,
                        history,
                        self.state.clone(),
                        approval_hook.clone(),
                    );
                }
                Err(error) => {
                    failed = true;
                    on_event(StreamLlmResponseEvent::Error(error.to_string()))?;
                    break;
                }
            }
        }

        // A failed turn's messages are dropped so the prompt can be resent, unless a tool already changed
        // data that needs recording.
        if failed && !called_tools {
            return self
                .save_without_prompt(unsaved_chat, retitled_chat, &request.prompt)
                .await;
        }

        unsaved_messages.extend(take_text(&mut reply_text, chat_id));
        self.persist(
            &mut unsaved_chat,
            &mut unsaved_messages,
            &mut unsaved_pictures,
        )
        .await?;
        for (position, snippet) in (0..).zip(request.context_snippets) {
            let snippet = ContextSnippet::new(None, prompt_id, snippet, position);
            self.ai_repository.upsert_context_snippet(&snippet).await?;
        }
        Ok(())
    }
}

impl DefaultAiStreamer {
    async fn open_chat(
        &self,
        request: &StreamAiRequestDto,
    ) -> Result<PromptedChat, AiStreamerError> {
        let Some(id) = request.chat_id else {
            let chat = Chat::from_prompt(&request.prompt);
            return Ok(PromptedChat {
                id: chat.id(),
                messages: Vec::new(),
                snippets_by_message: HashMap::new(),
                pictures: Vec::new(),
                unsaved: Some(chat),
                retitled: None,
            });
        };

        let messages = self.ai_repository.get_chat_messages_ordered(id).await?;
        let snippets = self.ai_repository.get_context_snippets_for_chat(id).await?;
        let pictures = self.ai_repository.get_pictures_for_chat(id).await?;
        let mut chat = self.ai_repository.get_chat_by_id(id).await?;
        // With a text prompt already in it, the title is one the user gave.
        let has_text_prompt = messages.iter().any(|message| {
            matches!(message.content(), MessageContent::Human(prompt) if !prompt.trim().is_empty())
        });
        let has_placeholder_title = chat.is_untitled() || chat.is_titled_from("");
        let retitled = (has_placeholder_title && !has_text_prompt).then(|| {
            let previous_title = chat.title().to_string();
            chat.title_from_prompt(&request.prompt);
            RetitledChat {
                chat,
                previous_title,
            }
        });
        Ok(PromptedChat {
            id,
            messages,
            snippets_by_message: group_snippets_by_message(snippets),
            pictures,
            unsaved: None,
            retitled,
        })
    }

    /// Writes the chat (if new) and the queued messages and their pictures, draining the queues. Commits first, as
    /// tools and `describe` read in this transaction, and a write after a read fails once anything else has written.
    async fn persist(
        &self,
        unsaved_chat: &mut Option<Chat>,
        messages: &mut Vec<Message>,
        pictures: &mut Vec<MessagePicture>,
    ) -> Result<(), AiStreamerError> {
        self.transaction_manager.save_changes().await?;
        if let Some(chat) = unsaved_chat.take() {
            self.ai_repository.upsert_chat(&chat).await?;
        }
        for message in messages.drain(..) {
            self.ai_repository.upsert_message(&message).await?;
        }
        for picture in pictures.drain(..) {
            self.ai_repository.insert_picture(&picture).await?;
        }
        Ok(())
    }

    /// Saves a chat whose prompt failed and is dropped, so it isn't named after it.
    async fn save_without_prompt(
        &self,
        mut unsaved_chat: Option<Chat>,
        retitled_chat: Option<RetitledChat>,
        prompt: &str,
    ) -> Result<(), AiStreamerError> {
        if let Some(chat) = &mut unsaved_chat {
            chat.set_untitled();
        }
        self.persist(&mut unsaved_chat, &mut Vec::new(), &mut Vec::new())
            .await?;
        if let Some(RetitledChat {
            chat,
            previous_title,
        }) = retitled_chat
        {
            // Read again, as the user may have renamed it meanwhile.
            let mut chat = self.ai_repository.get_chat_by_id(chat.id()).await?;
            if chat.is_titled_from(prompt) {
                chat.set_title(previous_title);
                self.ai_repository.upsert_chat(&chat).await?;
            }
        }
        Ok(())
    }
}

/// The prompt and history with their pictures left out, or `None` when they have none.
fn request_without_pictures(
    prompt: &RigMessage,
    history: &[RigMessage],
) -> Option<(RigMessage, Vec<RigMessage>)> {
    let has_pictures = |message: &RigMessage| message.images().next().is_some();
    if !has_pictures(prompt) && !history.iter().any(has_pictures) {
        return None;
    }
    let strip = |message: &RigMessage| without_pictures(message).unwrap_or_else(|| message.clone());
    Some((strip(prompt), history.iter().map(strip).collect()))
}

/// Takes the text streamed so far as a message, unless it's blank.
fn take_text(text: &mut String, chat_id: Uuid) -> Option<Message> {
    let text = std::mem::take(text);
    (!text.trim().is_empty()).then(|| Message::new(None, chat_id, MessageContent::Assistant(text)))
}

#[cfg(test)]
pub mod tests {
    use crate::ai_integration::tools::card_tool::card_approval_markdown;
    use crate::ai_integration::tools::update_card::tests::RecordingContentService;
    use crate::elements::services::element_content_service::ElementContentService;
    use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository;
    use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
    use crate::study::services::element_status_service::ElementStatusService;
    use crate::study::services::implementations::default_element_status_service::DefaultElementStatusService;
    use crate::study::services::implementations::default_learning_asset_scheduling_service::DefaultLearningAssetSchedulingService;
    use crate::study::services::implementations::default_leech_service::DefaultLeechService;
    use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingService;
    use crate::study::services::leech_service::LeechService;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};

    use injector::{injector::Injector, register_scope};
    use rig::{message::UserContent, test_utils::MockStreamEvent};

    use crate::{
        ai_integration::{
            ai_state::AiState,
            clients::mock_client::MockClient,
            entities::{chat::Chat, message::MessageContent},
            repositories::ai_repository::AiRepository,
            services::{
                agent_provider::AgentProvider,
                ai_client_provider::AiClientProvider,
                ai_streamer::{AiStreamer, StreamLlmResponseEvent},
                implementations::{
                    default_agent_provider::DefaultAgentProvider,
                    default_ai_client_provider::DefaultAiClientProvider,
                    default_tool_approval_resolver::DefaultToolApprovalResolver,
                    default_tools_provider::DefaultToolsProvider,
                },
                tools_provider::ToolsProvider,
            },
        },
        bibliographical_sources::{
            repositories::bibliographical_source_repository::BibliographicalSourceRepository,
            services::{
                bibliographical_source_service::BibliographicalSourceService,
                implementations::default_bibliographical_source_service::DefaultBibliographicalSourceService,
            },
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
                element_creation_service::ElementCreationService,
                element_index_service::ElementIndexService, priority_service::PriorityService,
            },
        },
        infrastructure::managers::sqlite::sqlite_transaction_manager::SqliteTransactionManager,
        infrastructure::repositories::{
            disk::disk_settings_repository::DiskSettingsRepository,
            sqlite::{
                sqlite_ai_repository::SqliteAiRepository,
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
    use tokio::sync::Mutex;

    use crate::common::services::lexical_json_converter::{
        LexicalJsonConverter, LexicalJsonConverterError,
    };

    use crate::ai_integration::prompts::approval_result_text;
    use crate::assets::entities::asset::Asset;
    use crate::assets::value_objects::asset_id::AssetId;

    use super::*;
    use crate::ai_integration::repositories::ai_document_repository::AiDocumentRepository;
    use crate::ai_integration::services::document_search_service::DocumentSearchService;
    use crate::ai_integration::services::implementations::default_document_search_service::DefaultDocumentSearchService;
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

    async fn initialize_test_injector(mock_client: MockClient, state: Arc<AiState>) -> Injector {
        let mut injector = create_test_injector().await;

        let mut settings = Settings::new(create_temp_directory().await, SettingsProfile::Default);
        settings.enable_ai = true;

        injector.register_singleton(Arc::new(Mutex::new(settings)));
        injector.register_singleton(Arc::new(mock_client));
        injector.register_singleton(state);
        injector.register_singleton::<dyn LexicalJsonConverter>(Arc::new(MockLexicalJsonConverter));

        register_scope!(injector, dyn SettingsRepository, DiskSettingsRepository);
        register_scope!(injector, dyn AiRepository, SqliteAiRepository);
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
            dyn crate::ai_integration::services::element_reader::ElementReader,
            crate::ai_integration::services::implementations::default_element_reader::DefaultElementReader
        );
        register_scope!(injector, dyn AgentProvider, DefaultAgentProvider);
        register_scope!(injector, dyn TransactionManager, SqliteTransactionManager);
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
            dyn ToolApprovalResolver,
            DefaultToolApprovalResolver
        );
        register_scope!(injector, dyn AiStreamer, DefaultAiStreamer);

        injector
    }

    #[tokio::test]
    pub async fn stream_new_chat_created_new_chat_and_added_messages() {
        // Arrange

        let sent_stream_answer = AtomicBool::new(false);

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                if let Some(RigMessage::User { content }) =
                    request.chat_history.last().map(Arc::as_ref)
                    && let Some(UserContent::Text(text)) = content.last()
                    && text.text() == "User prompt"
                    && !sent_stream_answer.load(Ordering::Relaxed)
                {
                    sent_stream_answer.store(true, Ordering::Relaxed);
                    return Some(MockStreamEvent::text("Bot answer".to_string()));
                }

                None
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let received_create_chat = Arc::new(AtomicBool::new(false));
        let received_in_progress = Arc::new(AtomicBool::new(false));

        // Clone before moving into closure
        let received_create_chat_clone = Arc::clone(&received_create_chat);
        let received_in_progress_clone = Arc::clone(&received_in_progress);

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            ..Default::default()
        };

        // Act

        service
            .stream(
                request,
                Arc::new(move |event| {
                    match event {
                        StreamLlmResponseEvent::CreatedChat(chat) => {
                            received_create_chat_clone
                                .store(chat.title() == "User prompt", Ordering::Relaxed);
                        }
                        StreamLlmResponseEvent::InProgress { text, .. } => {
                            received_in_progress_clone
                                .store(text == "Bot answer", Ordering::Relaxed);
                        }
                        _ => (),
                    }
                    Ok(())
                }),
            )
            .await
            .unwrap();

        // Assert

        assert!(received_create_chat.load(Ordering::Relaxed));
        assert!(received_in_progress.load(Ordering::Relaxed));

        let chats = repository
            .get_all_chats_sorted_by_last_activity_desc()
            .await
            .unwrap();
        assert_eq!(1, chats.len());
        assert_eq!("User prompt", chats[0].0.title());

        let messages = repository
            .get_chat_messages_ordered(chats[0].0.id())
            .await
            .unwrap();
        assert_eq!(2, messages.len());

        assert_eq!(
            MessageContent::Human("User prompt".to_string()),
            *messages[0].content()
        );

        assert_eq!(
            MessageContent::Assistant("Bot answer".to_string()),
            *messages[1].content()
        );
    }

    #[tokio::test]
    pub async fn stream_new_prompt_resent_prior_message_context_snippets_to_the_ai() {
        // Arrange

        let resent_context = Arc::new(AtomicBool::new(false));
        let resent_context_clone = resent_context.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                let has_context = request.chat_history.iter().map(Arc::as_ref).any(|message| {
                    matches!(
                        message,
                        RigMessage::User { content }
                            if content.iter().any(|c| matches!(
                                c,
                                UserContent::Text(text) if text.text.contains("Prior selected passage")
                            ))
                    )
                });
                resent_context_clone.store(has_context, Ordering::Relaxed);

                None
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();
        let earlier_message = Message::new(
            None,
            chat_id,
            MessageContent::Human("Earlier prompt".to_string()),
        );
        repository.upsert_message(&earlier_message).await.unwrap();
        repository
            .upsert_context_snippet(&ContextSnippet::new(
                None,
                earlier_message.id(),
                "Prior selected passage".to_string(),
                0,
            ))
            .await
            .unwrap();

        let request = StreamAiRequestDto {
            prompt: "Follow-up prompt".to_string(),
            chat_id: Some(chat_id),
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        assert!(resent_context.load(Ordering::Relaxed));
    }

    /// Stores a small picture, as `attach_ai_picture` does.
    async fn insert_picture(
        scope: &injector::injector_scope::InjectorScope<'_>,
        data: &[u8],
    ) -> AssetId {
        let asset = Asset {
            id: AssetId::from_bytes(data),
            mime_type: "image/png".into(),
            data: data.to_vec(),
        };
        let assets = scope.resolve::<dyn AssetRepository>().await;
        assets.insert_if_missing(&asset).await.unwrap();
        asset.id
    }

    #[tokio::test]
    pub async fn stream_picture_in_a_chat_with_an_earlier_one_sent_and_numbered_both() {
        // Arrange

        let sent = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sent_clone = sent.clone();
        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                *sent_clone.lock().unwrap() = request
                    .chat_history
                    .iter()
                    .flat_map(|message| match message.as_ref() {
                        RigMessage::User { content } => content.clone(),
                        _ => Vec::new(),
                    })
                    .filter_map(|content| match content {
                        UserContent::Text(text) => Some(text.text),
                        UserContent::Image(_) => Some("<image>".to_string()),
                        _ => None,
                    })
                    .collect::<Vec<_>>();
                None
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn AiRepository>().await;
        let chat = Chat::new(None, "Cells".to_string());
        repository.upsert_chat(&chat).await.unwrap();
        let message = Message::new(
            None,
            chat.id(),
            MessageContent::Human("What's this?".into()),
        );
        repository.upsert_message(&message).await.unwrap();
        let earlier = insert_picture(&scope, b"earlier").await;
        for picture in MessagePicture::of_message(message.id(), vec![earlier]) {
            repository.insert_picture(&picture).await.unwrap();
        }
        let attached = insert_picture(&scope, b"attached").await;
        let request = StreamAiRequestDto {
            chat_id: Some(chat.id()),
            pictures: vec![attached.clone()],
            ..Default::default()
        };

        // Act

        scope
            .resolve::<dyn AiStreamer>()
            .await
            .stream(request, Arc::new(|_| Ok(())))
            .await
            .unwrap();

        // Assert

        assert_eq!(
            [
                "What's this?",
                "Picture 1, which the user attached:",
                "<image>",
                "Picture 2, which the user attached:",
                "<image>",
            ],
            sent.lock().unwrap()[..]
        );
        let saved = repository.get_pictures_for_chat(chat.id()).await.unwrap();
        assert_eq!(attached, saved[1].asset_id);
    }

    #[tokio::test]
    pub async fn stream_model_refuses_pictures_asked_again_without_them_and_told_the_user() {
        // Arrange

        let sent = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sent_clone = sent.clone();
        let answered = AtomicBool::new(false);
        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                let prompt = request.chat_history.last().unwrap().as_ref();
                if prompt.images().next().is_some() {
                    return Some(MockStreamEvent::error("No support for image input"));
                }
                if answered.swap(true, Ordering::Relaxed) {
                    return None;
                }
                if let RigMessage::User { content } = prompt {
                    sent_clone.lock().unwrap().extend(content.clone());
                }
                Some(MockStreamEvent::text("I can't see it"))
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let picture = insert_picture(&scope, b"cell").await;
        let request = StreamAiRequestDto {
            prompt: "What's this?".into(),
            pictures: vec![picture.clone()],
            ..Default::default()
        };
        let errors = Arc::new(AtomicU32::new(0));
        let errors_clone = errors.clone();
        let refusals = Arc::new(AtomicU32::new(0));
        let refusals_clone = refusals.clone();

        // Act

        scope
            .resolve::<dyn AiStreamer>()
            .await
            .stream(
                request,
                Arc::new(move |event| {
                    if matches!(event, StreamLlmResponseEvent::Error(_)) {
                        errors_clone.fetch_add(1, Ordering::Relaxed);
                    }
                    if matches!(event, StreamLlmResponseEvent::PicturesRefused { .. }) {
                        refusals_clone.fetch_add(1, Ordering::Relaxed);
                    }
                    Ok(())
                }),
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(0, errors.load(Ordering::Relaxed));
        assert_eq!(1, refusals.load(Ordering::Relaxed));
        assert_eq!(
            [
                UserContent::text("What's this?"),
                UserContent::text(
                    "[Picture 1, which the user attached, is left out, as this model can't be sent pictures.]"
                ),
            ],
            sent.lock().unwrap()[..]
        );
        let repository = scope.resolve::<dyn AiRepository>().await;
        let chats = repository
            .get_all_chats_sorted_by_last_activity_desc()
            .await
            .unwrap();
        let saved = repository
            .get_pictures_for_chat(chats[0].0.id())
            .await
            .unwrap();
        assert_eq!(picture, saved[0].asset_id);
    }

    #[tokio::test]
    pub async fn stream_new_prompt_with_context_snippets_attached_them_to_the_prompt_not_the_preamble()
     {
        // Arrange

        let attached_to_prompt = Arc::new(AtomicBool::new(false));
        let attached_to_prompt_clone = attached_to_prompt.clone();
        let in_preamble = Arc::new(AtomicBool::new(true));
        let in_preamble_clone = in_preamble.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                let prompt_has_snippet = matches!(
                    request.chat_history.last().map(Arc::as_ref),
                    Some(RigMessage::User { content })
                        if content.iter().any(|c| matches!(
                            c,
                            UserContent::Text(text)
                                if text.text.contains("Follow-up prompt")
                                    && text.text.contains("New selected passage")
                        ))
                );
                attached_to_prompt_clone.store(prompt_has_snippet, Ordering::Relaxed);
                let preamble_has_snippet = request.system_instructions().is_some_and(|p| p.contains("New selected passage"))
                    || request.chat_history.iter().map(Arc::as_ref).any(|message| {
                        matches!(
                            message,
                            RigMessage::System { content } if content.contains("New selected passage")
                        )
                    });
                in_preamble_clone.store(preamble_has_snippet, Ordering::Relaxed);

                None
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();

        let request = StreamAiRequestDto {
            prompt: "Follow-up prompt".to_string(),
            chat_id: Some(chat_id),
            context_snippets: vec!["New selected passage".to_string()],
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        assert!(attached_to_prompt.load(Ordering::Relaxed));
        assert!(!in_preamble.load(Ordering::Relaxed));
    }

    #[tokio::test]
    pub async fn stream_added_search_documents_tool_when_streaming() {
        // Arrange

        let valid_request = Arc::new(AtomicBool::new(false));
        let valid_request_clone = valid_request.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                if let Some(RigMessage::User { content }) = request.chat_history.last().map(Arc::as_ref)
                    && let Some(UserContent::Text(text)) = content.last()
                    && text.text() == "User prompt"
                    // search_documents plus the always-on card and library tools.
                    && request.tools.len() == 5
                    && request.tools.iter().any(|tool| tool.name == "search_documents")
                    && request.tools.iter().any(|tool| tool.name == "create_card")
                {
                    valid_request_clone.store(true, Ordering::Relaxed);
                }

                None
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();
        repository
            .upsert_message(&Message::new(
                None,
                chat_id,
                MessageContent::Document(
                    crate::ai_integration::entities::message::DocumentContent {
                        file_name: "file.pdf".to_string(),
                    },
                ),
            ))
            .await
            .unwrap();

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            chat_id: Some(chat_id),
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        assert!(valid_request.load(Ordering::Relaxed));
    }

    #[tokio::test]
    pub async fn stream_cancelled_response_stopped_generation() {
        // Arrange

        let last_sent_message = Arc::new(AtomicU32::new(1));
        let ai_state = Arc::new(AiState::default());
        let ai_state_clone = ai_state.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                if let Some(RigMessage::User { content }) =
                    request.chat_history.last().map(Arc::as_ref)
                    && let Some(UserContent::Text(text)) = content.last()
                    && text.text() == "User prompt"
                {
                    let current = last_sent_message.load(Ordering::Relaxed);
                    if current > 3 {
                        ai_state_clone.cancel_generation();
                    }
                    last_sent_message.store(current + 1, Ordering::Relaxed);
                    return Some(MockStreamEvent::text(current.to_string()));
                }

                None
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, ai_state).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        let chats = repository
            .get_all_chats_sorted_by_last_activity_desc()
            .await
            .unwrap();
        let messages = repository
            .get_chat_messages_ordered(chats[0].0.id())
            .await
            .unwrap();
        // rig reads a chunk ahead, so the one streaming when it stopped may be dropped.
        let MessageContent::Assistant(text) = messages[1].content() else {
            panic!("Expected the partial answer");
        };
        assert!(!text.is_empty() && "123".starts_with(text.as_str()));
    }

    #[tokio::test]
    pub async fn stream_error_during_stream_called_correct_event_and_saved_only_the_chat() {
        // Arrange

        let sent_stream_answer = AtomicBool::new(false);

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |request| {
                if let Some(RigMessage::User { content }) =
                    request.chat_history.last().map(Arc::as_ref)
                    && let Some(UserContent::Text(text)) = content.last()
                    && text.text() == "User prompt"
                {
                    if sent_stream_answer.load(Ordering::Relaxed) {
                        // Fail on second time.
                        return Some(MockStreamEvent::error("error from AI".to_string()));
                    } else {
                        sent_stream_answer.store(true, Ordering::Relaxed);
                        return Some(MockStreamEvent::text("Bot answer".to_string()));
                    }
                }

                None
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let received_error = Arc::new(AtomicBool::new(false));
        let received_error_clone = received_error.clone();

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            ..Default::default()
        };

        // Act

        service
            .stream(
                request,
                Arc::new(move |event| {
                    if let StreamLlmResponseEvent::Error(error) = event {
                        received_error_clone
                            .store(error == "ProviderError: error from AI", Ordering::Relaxed);
                    }
                    Ok(())
                }),
            )
            .await
            .unwrap();

        // Assert

        assert!(received_error.load(Ordering::Relaxed));

        let chats = repository
            .get_all_chats_sorted_by_last_activity_desc()
            .await
            .unwrap();
        assert_eq!(1, chats.len());

        let messages = repository
            .get_chat_messages_ordered(chats[0].0.id())
            .await
            .unwrap();
        assert!(messages.is_empty());
    }

    #[tokio::test]
    pub async fn stream_text_after_only_pictures_titled_the_chat_unless_it_failed() {
        // Arrange

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(|request| {
                match request.chat_history.last().map(Arc::as_ref) {
                    Some(RigMessage::User { content }) if matches!(content.last(), Some(UserContent::Text(text)) if text.text() == "Failing") => {
                        Some(MockStreamEvent::error("error from AI".to_string()))
                    }
                    _ => None,
                }
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;
        let picture = insert_picture(&scope, b"cell").await;

        // Act

        let mut chat_id = None;
        let mut titles = Vec::new();
        for (prompt, pictures) in [
            ("", vec![picture]),
            ("Failing", Vec::new()),
            ("Working", Vec::new()),
            ("Later", Vec::new()),
        ] {
            let request = StreamAiRequestDto {
                prompt: prompt.to_string(),
                chat_id,
                pictures,
                ..Default::default()
            };
            service.stream(request, Arc::new(|_| Ok(()))).await.unwrap();
            let chats = repository
                .get_all_chats_sorted_by_last_activity_desc()
                .await
                .unwrap();
            chat_id = Some(chats[0].0.id());
            titles.push(chats[0].0.title().to_string());
        }

        // Assert

        assert_eq!(vec!["Picture", "Picture", "Working", "Working"], titles);
    }

    #[tokio::test]
    pub async fn stream_after_a_first_prompt_failed_titled_the_chat_from_the_next_one() {
        // Arrange

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(|request| {
                match request.chat_history.last().map(Arc::as_ref) {
                    Some(RigMessage::User { content }) if matches!(content.last(), Some(UserContent::Text(text)) if text.text() == "Failing") => {
                        Some(MockStreamEvent::error("error from AI".to_string()))
                    }
                    _ => None,
                }
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;
        let created = Arc::new(AtomicU32::new(0));

        // Act

        let mut chat_id = None;
        let mut titles = Vec::new();
        for prompt in ["Failing", "Working", "Later"] {
            let request = StreamAiRequestDto {
                prompt: prompt.to_string(),
                chat_id,
                ..Default::default()
            };
            let created = created.clone();
            service
                .stream(
                    request,
                    Arc::new(move |event| {
                        if let StreamLlmResponseEvent::CreatedChat(_) = event {
                            created.fetch_add(1, Ordering::Relaxed);
                        }
                        Ok(())
                    }),
                )
                .await
                .unwrap();
            let chats = repository
                .get_all_chats_sorted_by_last_activity_desc()
                .await
                .unwrap();
            chat_id = Some(chats[0].0.id());
            titles.push(chats[0].0.title().to_string());
            if prompt == "Working" {
                // The user's own title now, though it reads like the placeholder.
                let mut chat = chats[0].0.clone();
                chat.set_title("New chat".to_string());
                repository.upsert_chat(&chat).await.unwrap();
            }
        }

        // Assert

        assert_eq!(vec!["New chat", "Working", "New chat"], titles);
        assert_eq!(1, created.load(Ordering::Relaxed));
    }

    #[tokio::test(flavor = "multi_thread")]
    pub async fn stream_untitled_chat_renamed_while_replying_kept_the_users_title() {
        // Arrange

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(|_| {
                Some(MockStreamEvent::error("error from AI".to_string()))
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;
        let mut chat = Chat::from_prompt("Failed");
        chat.set_untitled();
        repository.upsert_chat(&chat).await.unwrap();
        let request = StreamAiRequestDto {
            prompt: "Prompt".to_string(),
            chat_id: Some(chat.id()),
            ..Default::default()
        };
        chat.set_title("Mine".to_string());
        let renaming = repository.clone();

        // Act

        service
            .stream(
                request,
                Arc::new(move |_| {
                    tokio::task::block_in_place(|| {
                        tokio::runtime::Handle::current().block_on(renaming.upsert_chat(&chat))
                    })
                    .unwrap();
                    Ok(())
                }),
            )
            .await
            .unwrap();

        // Assert

        let chats = repository
            .get_all_chats_sorted_by_last_activity_desc()
            .await
            .unwrap();
        assert_eq!("Mine", chats[0].0.title());
    }

    #[tokio::test]
    pub async fn stream_error_in_existing_chat_did_not_save_prompt_or_snippets() {
        // Arrange

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(|_| {
                Some(MockStreamEvent::error("error from AI".to_string()))
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();
        let earlier_message = Message::new(
            None,
            chat_id,
            MessageContent::Human("Earlier prompt".to_string()),
        );
        repository.upsert_message(&earlier_message).await.unwrap();

        let request = StreamAiRequestDto {
            prompt: "Follow-up prompt".to_string(),
            chat_id: Some(chat_id),
            context_snippets: vec!["Selected passage".to_string()],
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        let messages = repository.get_chat_messages_ordered(chat_id).await.unwrap();
        assert_eq!(
            vec![earlier_message.id()],
            messages.iter().map(|m| m.id()).collect::<Vec<_>>()
        );
        assert!(
            repository
                .get_context_snippets_for_chat(chat_id)
                .await
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    pub async fn stream_tool_call_saves_tool_call_and_tool_result_messages() {
        // Arrange

        let call_count = Arc::new(AtomicU32::new(0));
        let call_count_clone = call_count.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |_| {
                match call_count_clone.fetch_add(1, Ordering::Relaxed) {
                    0 => Some(MockStreamEvent::tool_call(
                        "tc-1".to_string(),
                        "search_documents".to_string(),
                        serde_json::json!({ "query": "test", "maxResults": 3 }),
                    )),
                    2 => Some(MockStreamEvent::text("Final answer".to_string())),
                    _ => None,
                }
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();
        repository
            .upsert_message(&Message::new(
                None,
                chat_id,
                MessageContent::Document(
                    crate::ai_integration::entities::message::DocumentContent {
                        file_name: "file.pdf".to_string(),
                    },
                ),
            ))
            .await
            .unwrap();

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            chat_id: Some(chat_id),
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        let messages = repository.get_chat_messages_ordered(chat_id).await.unwrap();

        assert_eq!(5, messages.len());
        assert!(matches!(messages[0].content(), MessageContent::Document(_)));
        assert!(matches!(messages[1].content(), MessageContent::Human(_)));
        assert!(matches!(messages[2].content(), MessageContent::ToolCall(_)));
        assert!(matches!(
            messages[3].content(),
            MessageContent::ToolResult(_)
        ));
        assert!(matches!(
            messages[4].content(),
            MessageContent::Assistant(_)
        ));

        if let (MessageContent::ToolCall(tc), MessageContent::ToolResult(tr)) =
            (messages[2].content(), messages[3].content())
        {
            assert_eq!(tc.id, tr.id);
            assert_eq!(tc.name, "search_documents");
        } else {
            panic!("Expected ToolCall and ToolResult messages");
        }
    }

    /// Stops the generation when the tool searches, as a user stopping while it runs would.
    struct CancellingSearch(Arc<AiState>);

    #[async_trait::async_trait]
    impl DocumentSearchService for CancellingSearch {
        async fn search(
            &self,
            _chat_id: Uuid,
            _query: &str,
            _max_matches: usize,
            _window: crate::search::utils::text_matches::SnippetWindow,
        ) -> Result<
            crate::ai_integration::services::document_search_service::DocumentSearchResults,
            crate::common::repository_error::RepositoryError,
        > {
            self.0.cancel_generation();
            Ok(Default::default())
        }
    }

    #[tokio::test]
    pub async fn stream_cancelled_while_tool_runs_saved_tool_result_without_asking_ai_again() {
        // Arrange

        let call_count = Arc::new(AtomicU32::new(0));
        let call_count_clone = call_count.clone();
        let ai_state = Arc::new(AiState::default());
        let ai_state_clone = ai_state.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |_| {
                match call_count_clone.fetch_add(1, Ordering::Relaxed) {
                    0 => Some(MockStreamEvent::tool_call(
                        "tc-1",
                        "search_documents",
                        serde_json::json!({ "query": "test", "maxResults": 3 }),
                    )),
                    1 => None,
                    _ => panic!("The AI was asked again after the stop"),
                }
            }))),
            ..Default::default()
        };

        let mut injector = initialize_test_injector(mock_client, ai_state).await;
        // The user stops while the tool searches the uploaded files.
        injector.register_singleton::<dyn DocumentSearchService>(Arc::new(CancellingSearch(
            ai_state_clone,
        )));
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();
        repository
            .upsert_message(&Message::new(
                None,
                chat_id,
                MessageContent::Document(
                    crate::ai_integration::entities::message::DocumentContent {
                        file_name: "file.pdf".to_string(),
                    },
                ),
            ))
            .await
            .unwrap();

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            chat_id: Some(chat_id),
            ..Default::default()
        };

        // Act

        service
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        // Assert

        let messages = repository.get_chat_messages_ordered(chat_id).await.unwrap();

        assert_eq!(4, messages.len());
        let (MessageContent::ToolCall(tool_call), MessageContent::ToolResult(tool_result)) =
            (messages[2].content(), messages[3].content())
        else {
            panic!("Expected the tool call and its result");
        };
        assert_eq!(tool_call.id, tool_result.id);
    }

    #[tokio::test]
    pub async fn stream_approval_required_tool_call_persisted_pending_approval_under_emitted_message_id()
     {
        // Arrange

        let call_count = Arc::new(AtomicU32::new(0));
        let call_count_clone = call_count.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |_| {
                match call_count_clone.fetch_add(1, Ordering::Relaxed) {
                    0 => Some(MockStreamEvent::tool_call(
                        "tc-1".to_string(),
                        "create_card".to_string(),
                        serde_json::json!({ "front": "Q", "back": "A" }),
                    )),
                    2 => Some(MockStreamEvent::text("Done".to_string())),
                    _ => None,
                }
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;
        let card_repository = scope.resolve::<dyn CardRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();

        let request = StreamAiRequestDto {
            prompt: "Make a card".to_string(),
            chat_id: Some(chat_id),
            ..Default::default()
        };

        let emitted_message_id = Arc::new(std::sync::Mutex::new(None));
        let emitted_message_id_clone = emitted_message_id.clone();

        // Act

        service
            .stream(
                request,
                Arc::new(move |event| {
                    if let StreamLlmResponseEvent::ToolCall {
                        message_id,
                        approval_markdown,
                        ..
                    } = event
                    {
                        *emitted_message_id_clone.lock().unwrap() =
                            Some((message_id, approval_markdown));
                    }
                    Ok(())
                }),
            )
            .await
            .unwrap();

        // Assert

        let (message_id, approval_markdown) = emitted_message_id.lock().unwrap().take().unwrap();
        assert_eq!(Some(card_approval_markdown("Q", "A")), approval_markdown);
        let message = repository.get_message_by_id(message_id).await.unwrap();
        let MessageContent::ToolCall(tool_call) = message.content() else {
            panic!("Expected a tool call message");
        };
        assert_eq!(
            Some(ToolApproval::pending(serde_json::json!({
                "chatId": chat_id,
                "elementId": null,
            }))),
            tool_call.approval
        );
        let messages = repository.get_chat_messages_ordered(chat_id).await.unwrap();
        let tool_result = messages
            .iter()
            .find_map(|message| match message.content() {
                MessageContent::ToolResult(result) => Some(result),
                _ => None,
            })
            .expect("Expected the held-back call's result");
        assert_eq!(
            approval_result_text(&ToolApproval::pending(serde_json::Value::Null)),
            tool_result.text
        );
        assert!(card_repository.get_all().await.unwrap().is_empty());
    }

    #[tokio::test]
    pub async fn stream_tool_call_emitted_tool_call_and_tool_result_events_while_streaming() {
        // Arrange

        let call_count = Arc::new(AtomicU32::new(0));
        let call_count_clone = call_count.clone();

        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |_| {
                match call_count_clone.fetch_add(1, Ordering::Relaxed) {
                    0 => Some(MockStreamEvent::tool_call(
                        "tc-1".to_string(),
                        "search_documents".to_string(),
                        serde_json::json!({ "query": "test", "maxResults": 3 }),
                    )),
                    2 => Some(MockStreamEvent::text("Final answer".to_string())),
                    _ => None,
                }
            }))),
            ..Default::default()
        };

        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let repository = scope.resolve::<dyn AiRepository>().await;

        let chat = Chat::new(None, "Chat title".to_string());
        let chat_id = chat.id();
        repository.upsert_chat(&chat).await.unwrap();
        repository
            .upsert_message(&Message::new(
                None,
                chat_id,
                MessageContent::Document(
                    crate::ai_integration::entities::message::DocumentContent {
                        file_name: "file.pdf".to_string(),
                    },
                ),
            ))
            .await
            .unwrap();

        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            chat_id: Some(chat_id),
            ..Default::default()
        };

        let received_events = Arc::new(std::sync::Mutex::new(Vec::new()));
        let received_events_clone = received_events.clone();

        // Act

        service
            .stream(
                request,
                Arc::new(move |event| {
                    if matches!(
                        event,
                        StreamLlmResponseEvent::ToolCall { .. }
                            | StreamLlmResponseEvent::ToolResult { .. }
                    ) {
                        received_events_clone.lock().unwrap().push(event);
                    }
                    Ok(())
                }),
            )
            .await
            .unwrap();

        // Assert

        let received_events = received_events.lock().unwrap();
        assert_eq!(2, received_events.len());
        assert!(matches!(
            received_events[0],
            StreamLlmResponseEvent::ToolCall { .. }
        ));
        assert!(matches!(
            received_events[1],
            StreamLlmResponseEvent::ToolResult { .. }
        ));

        if let (
            StreamLlmResponseEvent::ToolCall { tool_call, .. },
            StreamLlmResponseEvent::ToolResult { tool_result, .. },
        ) = (&received_events[0], &received_events[1])
        {
            assert_eq!(tool_call.id, tool_result.id);
            assert_eq!(tool_call.name, "search_documents");
        } else {
            unreachable!();
        }
    }

    /// Runs one prompt in a new chat with an uploaded file, the AI streaming `events` until a `None`
    /// ends each of its replies, and returns the chat's messages.
    async fn messages_after(events: Vec<Option<MockStreamEvent>>) -> Vec<Message> {
        let events = std::sync::Mutex::new(events.into_iter());
        let mock_client = MockClient {
            stream_fn: Arc::new(Some(Box::new(move |_| {
                events.lock().unwrap().next().flatten()
            }))),
            ..Default::default()
        };
        let injector = initialize_test_injector(mock_client, Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn AiRepository>().await;
        let chat = Chat::new(None, "Chat title".to_string());
        repository.upsert_chat(&chat).await.unwrap();
        let file = crate::ai_integration::entities::message::DocumentContent {
            file_name: "file.pdf".to_string(),
        };
        repository
            .upsert_message(&Message::new(
                None,
                chat.id(),
                MessageContent::Document(file),
            ))
            .await
            .unwrap();
        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            chat_id: Some(chat.id()),
            ..Default::default()
        };

        scope
            .resolve::<dyn AiStreamer>()
            .await
            .stream(request, Arc::new(move |_| Ok(())))
            .await
            .unwrap();

        repository
            .get_chat_messages_ordered(chat.id())
            .await
            .unwrap()
    }

    #[tokio::test]
    pub async fn stream_text_around_a_tool_call_saved_in_the_order_written() {
        // Arrange

        let search = serde_json::json!({ "query": "test", "maxResults": 3 });
        let events = vec![
            Some(MockStreamEvent::text("Looking it up.".to_string())),
            Some(MockStreamEvent::tool_call(
                "tc-1",
                "search_documents",
                search,
            )),
            None,
            Some(MockStreamEvent::text("Nothing there.".to_string())),
            None,
        ];

        // Act

        let messages = messages_after(events).await;

        // Assert

        assert_eq!(6, messages.len());
        assert_eq!(
            MessageContent::Assistant("Looking it up.".to_string()),
            *messages[2].content()
        );
        assert!(matches!(messages[3].content(), MessageContent::ToolCall(_)));
        assert!(matches!(
            messages[4].content(),
            MessageContent::ToolResult(_)
        ));
        assert_eq!(
            MessageContent::Assistant("Nothing there.".to_string()),
            *messages[5].content()
        );
    }

    #[tokio::test]
    pub async fn stream_invalid_call_needing_approval_told_the_ai_instead_of_asking_the_user() {
        // Arrange

        let nothing_hidden = serde_json::json!({ "text": "The capital is Paris." });
        let events = vec![
            Some(MockStreamEvent::tool_call(
                "tc-1",
                "create_cloze_card",
                nothing_hidden,
            )),
            None,
            Some(MockStreamEvent::text("Done".to_string())),
            None,
        ];

        // Act

        let messages = messages_after(events).await;

        // Assert

        let (MessageContent::ToolCall(call), MessageContent::ToolResult(result)) =
            (messages[2].content(), messages[3].content())
        else {
            panic!("Expected the tool call and its result");
        };
        assert_eq!(None, call.approval);
        assert!(call.invalid);
        assert!(result.text.contains("must wrap each part to hide"));
    }

    #[tokio::test]
    pub async fn stream_new_chat_when_ai_is_not_set_up_did_not_announce_the_chat() {
        // Arrange

        let injector =
            initialize_test_injector(MockClient::default(), Arc::new(AiState::default())).await;
        let scope = injector.start_scope();
        let settings_repository = scope.resolve::<dyn SettingsRepository>().await;
        let mut settings = settings_repository.get_settings().await;
        settings.enable_ai = false;
        settings_repository.save_settings(settings).await.unwrap();
        let service = scope.resolve::<dyn AiStreamer>().await;
        let announced = Arc::new(AtomicBool::new(false));
        let announced_clone = announced.clone();
        let request = StreamAiRequestDto {
            prompt: "User prompt".to_string(),
            ..Default::default()
        };

        // Act

        let actual = service
            .stream(
                request,
                Arc::new(move |_| {
                    announced_clone.store(true, Ordering::Relaxed);
                    Ok(())
                }),
            )
            .await;

        // Assert

        assert!(actual.is_err());
        assert!(!announced.load(Ordering::Relaxed));
    }
}
