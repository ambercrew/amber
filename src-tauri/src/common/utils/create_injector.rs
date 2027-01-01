use std::sync::Arc;

use injector::{injector::Injector, register_scope};
use tauri::Url;
use tokio::sync::Mutex;

use crate::ai_integration::ai_state::AiState;
use crate::ai_integration::chat_gpt_state::ChatGptState;
use crate::ai_integration::clients::chat_gpt_auth_client::ChatGptAuthClient;
use crate::ai_integration::clients::local_apps::locator::LocalAppLocator;
use crate::ai_integration::services::chat_gpt_authenticator::ChatGptAuthenticator;
use crate::ai_integration::services::implementations::default_chat_gpt_authenticator::DefaultChatGptAuthenticator;
use crate::infrastructure::clients::http_chat_gpt_auth_client::HttpChatGptAuthClient;
use crate::ai_integration::repositories::ai_prompt_repository::AiPromptRepository;
use crate::ai_integration::repositories::ai_repository::AiRepository;
use crate::ai_integration::services::ai_prompt_service::AiPromptService;
use crate::ai_integration::services::chat_brancher::ChatBrancher;
use crate::ai_integration::services::implementations::default_chat_brancher::DefaultChatBrancher;
use crate::ai_integration::services::implementations::default_ai_prompt_service::DefaultAiPromptService;
use crate::ai_integration::services::agent_provider::AgentProvider;
use crate::ai_integration::services::ai_client_provider::AiClientProvider;
use crate::ai_integration::services::ai_streamer::AiStreamer;
use crate::ai_integration::services::tools_provider::ToolsProvider;
use crate::ai_integration::services::tool_approval_resolver::ToolApprovalResolver;
use crate::ai_integration::services::chat_titler::ChatTitler;
use crate::ai_integration::services::implementations::default_recall_coach::DefaultRecallCoach;
use crate::ai_integration::services::recall_coach::RecallCoach;
use crate::infrastructure::repositories::sqlite::sqlite_recall_checkpoint_repository::SqliteRecallCheckpointRepository;
use crate::recall::repositories::recall_checkpoint_repository::RecallCheckpointRepository;
use crate::infrastructure::repositories::sqlite::sqlite_recall_attempt_repository::SqliteRecallAttemptRepository;
use crate::infrastructure::repositories::sqlite::sqlite_recall_section_repository::SqliteRecallSectionRepository;
use crate::recall::repositories::recall_section_repository::RecallSectionRepository;
use crate::recall::repositories::recall_attempt_repository::RecallAttemptRepository;
use crate::recall::services::implementations::default_recall_checkpoint_service::DefaultRecallCheckpointService;
use crate::recall::services::recall_checkpoint_service::RecallCheckpointService;
use crate::recall::services::implementations::default_recall_section_service::DefaultRecallSectionService;
use crate::recall::services::recall_section_service::RecallSectionService;
use crate::ai_integration::repositories::ai_document_repository::AiDocumentRepository;
use crate::ai_integration::services::document_search_service::DocumentSearchService;
use crate::ai_integration::services::document_uploader::DocumentUploader;
use crate::ai_integration::services::element_reader::ElementReader;
use crate::ai_integration::services::implementations::default_element_reader::DefaultElementReader;
use crate::ai_integration::services::implementations::default_document_search_service::DefaultDocumentSearchService;
use crate::infrastructure::repositories::sqlite::sqlite_ai_document_repository::SqliteAiDocumentRepository;
use crate::ai_integration::services::implementations::default_agent_provider::DefaultAgentProvider;
use crate::ai_integration::services::implementations::default_ai_client_provider::DefaultAiClientProvider;
use crate::ai_integration::services::implementations::default_ai_streamer::DefaultAiStreamer;
use crate::ai_integration::services::implementations::default_picture_attacher::DefaultPictureAttacher;
use crate::ai_integration::services::picture_attacher::PictureAttacher;
use crate::ai_integration::services::implementations::default_tools_provider::DefaultToolsProvider;
use crate::ai_integration::services::implementations::default_tool_approval_resolver::DefaultToolApprovalResolver;
use crate::ai_integration::services::implementations::default_chat_titler::DefaultChatTitler;
use crate::ai_integration::services::implementations::default_document_uploader::DefaultDocumentUploader;
use crate::assets::repositories::asset_repository::AssetRepository;
use crate::assets::services::asset_service::AssetService;
use crate::assets::services::implementations::default_asset_service::DefaultAssetService;
use crate::backend::services::{
    authenticator::Authenticator, implementations::default_authenticator::DefaultAuthenticator,
};
use crate::common::event_manager::EventManager;
use crate::common::request_bridge::RequestBridge;
use crate::common::services::implementations::tauri_event_manager::TauriEventManager;
use crate::common::services::implementations::tauri_lexical_html_converter::TauriLexicalHtmlConverter;
use crate::common::services::implementations::tauri_lexical_json_converter::TauriLexicalJsonConverter;
use crate::common::services::lexical_html_converter::LexicalHtmlConverter;
use crate::common::services::lexical_json_converter::LexicalJsonConverter;
#[cfg(test)]
use crate::common::utils::create_sqlite_pool::create_sqlite_pool;
#[cfg(not(test))]
use crate::common::utils::create_sqlite_pool::create_sqlite_pool_from_location;
use crate::database::database_connection_manager::DatabaseConnectionManager;
use crate::database::transaction_manager::TransactionManager;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::extract_repository::ExtractRepository;
use crate::elements::repositories::folder_repository::FolderRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::repositories::learning_asset_mark_repository::LearningAssetMarkRepository;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::services::element_content_service::ElementContentService;
use crate::elements::services::element_creation_service::ElementCreationService;
use crate::anki_sync::clients::anki_connect::AnkiConnectClient;
use crate::anki_sync::repositories::anki_sync_repository::AnkiSyncRepository;
use crate::anki_sync::services::anki_sync_service::AnkiSyncService;
use crate::anki_sync::services::implementations::default_anki_sync_service::DefaultAnkiSyncService;
use crate::infrastructure::clients::http_anki_connect_client::HttpAnkiConnectClient;
use crate::anki_sync::services::implementations::tauri_sync_frontend::TauriSyncFrontend;
use crate::anki_sync::services::sync_frontend::SyncFrontend;
use crate::import::repositories::anki_card_link_repository::AnkiCardLinkRepository;
use crate::import::services::anki_import_service::AnkiImportService;
use crate::import::services::implementations::default_anki_import_service::DefaultAnkiImportService;
use crate::import::services::implementations::tauri_imported_html_converter::TauriImportedHtmlConverter;
use crate::import::services::imported_html_converter::ImportedHtmlConverter;
use crate::elements::services::element_naming_service::ElementNamingService;
use crate::elements::services::element_details_service::ElementDetailsService;
use crate::elements::services::element_index_service::ElementIndexService;
use crate::elements::services::element_move_service::ElementMoveService;
use crate::elements::services::element_tree_service::ElementTreeService;
use crate::elements::services::implementations::default_learning_asset_parts_service::DefaultLearningAssetPartsService;
use crate::elements::services::learning_asset_parts_service::LearningAssetPartsService;
use crate::elements::services::implementations::default_element_content_service::DefaultElementContentService;
use crate::elements::services::implementations::default_element_creation_service::DefaultElementCreationService;
use crate::elements::services::implementations::default_element_naming_service::DefaultElementNamingService;
use crate::elements::services::implementations::default_element_details_service::DefaultElementDetailsService;
use crate::elements::services::implementations::default_element_index_service::DefaultElementIndexService;
use crate::elements::services::implementations::default_element_move_service::DefaultElementMoveService;
use crate::elements::services::implementations::default_element_tree_service::DefaultElementTreeService;
use crate::elements::services::implementations::default_pdf_highlights_service::DefaultPdfHighlightsService;
use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
use crate::elements::services::pdf_highlights_service::PdfHighlightsService;
use crate::elements::services::priority_service::PriorityService;
use crate::infrastructure::clients::amber_backend_http_client::AmberBackendHttpClient;
use crate::infrastructure::managers::sqlite::sqlite_database_connection_manager::SqliteDatabaseConnectionManager;
use crate::infrastructure::managers::sqlite::sqlite_transaction_manager::SqliteTransactionManager;
use crate::infrastructure::repositories::disk::disk_secrets_repository::DiskSecretsRepository;
use crate::infrastructure::repositories::disk::disk_settings_repository::DiskSettingsRepository;
use crate::infrastructure::repositories::sqlite::sqlite_asset_repository::SqliteAssetRepository;
use crate::infrastructure::repositories::sqlite::sqlite_card_repository::SqliteCardRepository;
use crate::infrastructure::repositories::sqlite::sqlite_card_review_log_repository::SqliteCardReviewLogRepository;
use crate::infrastructure::repositories::sqlite::sqlite_card_review_repository::SqliteCardReviewRepository;
use crate::infrastructure::repositories::sqlite::sqlite_extract_repository::SqliteExtractRepository;
use crate::infrastructure::repositories::sqlite::sqlite_folder_repository::SqliteFolderRepository;
use crate::infrastructure::repositories::sqlite::sqlite_local_configuration_repository::SqliteLocalConfigurationRepository;
use crate::infrastructure::repositories::sqlite::sqlite_synced_configuration_repository::SqliteSyncedConfigurationRepository;
use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_mark_repository::SqliteLearningAssetMarkRepository;
use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_repository::SqliteLearningAssetRepository;
use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository;
use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository;
use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_deferral_repository::SqliteLearningAssetDeferralRepository;
use crate::infrastructure::repositories::sqlite::sqlite_ai_prompt_repository::SqliteAiPromptRepository;
use crate::infrastructure::repositories::sqlite::sqlite_ai_repository::SqliteAiRepository;
use crate::infrastructure::repositories::sqlite::sqlite_bibliographical_source_repository::SqliteBibliographicalSourceRepository;
use crate::infrastructure::repositories::sqlite::sqlite_saved_query_repository::SqliteSavedQueryRepository;
use crate::infrastructure::repositories::sqlite::sqlite_anki_card_link_repository::SqliteAnkiCardLinkRepository;
use crate::infrastructure::repositories::sqlite::sqlite_anki_sync_repository::SqliteAnkiSyncRepository;
use crate::infrastructure::repositories::sqlite::sqlite_image_occlusion_repository::SqliteImageOcclusionRepository;
use crate::image_occlusion::repositories::image_occlusion_repository::ImageOcclusionRepository;
use crate::image_occlusion::services::image_occlusion_service::ImageOcclusionService;
use crate::image_occlusion::services::implementations::tauri_occlusion_card_content_builder::TauriOcclusionCardContentBuilder;
use crate::image_occlusion::services::occlusion_card_content_builder::OcclusionCardContentBuilder;
use crate::image_occlusion::services::implementations::default_image_occlusion_service::DefaultImageOcclusionService;
use crate::infrastructure::repositories::sqlite::sqlite_statistics_repository::SqliteStatisticsRepository;
use crate::infrastructure::repositories::sqlite::sqlite_content_search_repository::SqliteContentSearchRepository;
use crate::infrastructure::repositories::sqlite::sqlite_search_repository::SqliteSearchRepository;
use crate::infrastructure::repositories::sqlite::sqlite_study_profile_repository::SqliteStudyProfileRepository;
use crate::infrastructure::repositories::sqlite::sqlite_trash_repository::SqliteTrashRepository;
use crate::infrastructure::value_objects::app_data_directory::AppDataDirectory;
use crate::infrastructure::value_objects::db_pool::DbPool;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;
use crate::local_configurations::repositories::local_configuration_repository::LocalConfigurationRepository;
use crate::local_configurations::repositories::synced_configuration_repository::SyncedConfigurationRepository;
use crate::secrets::repositories::secrets_repository::SecretsRepository;
use crate::settings::entities::settings::Settings;
use crate::settings::repositories::settings_repository::SettingsRepository;
use crate::sync::engine::SyncEngine;
use crate::sync::post_sync_task::PostSyncTask;
use crate::sync::post_sync_tasks::PostSyncTasks;
use crate::sync::store::SyncStore;
#[cfg(not(test))]
use crate::settings::value_objects::settings_profile::SettingsProfile;
use crate::bibliographical_sources::repositories::bibliographical_source_repository::BibliographicalSourceRepository;
use crate::bibliographical_sources::services::implementations::default_bibliographical_source_service::DefaultBibliographicalSourceService;
use crate::bibliographical_sources::services::bibliographical_source_service::BibliographicalSourceService;
use crate::saved_queries::repositories::saved_query_repository::SavedQueryRepository;
use crate::saved_queries::services::implementations::default_saved_query_service::DefaultSavedQueryService;
use crate::saved_queries::services::saved_query_service::SavedQueryService;
use crate::statistics::repositories::statistics_repository::StatisticsRepository;
use crate::statistics::services::implementations::default_statistics_service::DefaultStatisticsService;
use crate::statistics::services::statistics_service::StatisticsService;
use crate::search::repositories::content_search_repository::ContentSearchRepository;
use crate::search::repositories::search_repository::SearchRepository;
use crate::search::services::content_search_service::ContentSearchService;
use crate::search::services::implementations::default_content_search_service::DefaultContentSearchService;
use crate::search::services::implementations::default_search_service::DefaultSearchService;
use crate::search::services::search_service::SearchService;
use crate::study::repositories::card_review_log_repository::CardReviewLogRepository;
use crate::study::repositories::card_review_repository::CardReviewRepository;
use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
use crate::study::repositories::learning_asset_deferral_repository::LearningAssetDeferralRepository;
use crate::study::repositories::study_profile_repository::StudyProfileRepository;
use crate::study::services::card_grading_service::CardGradingService;
use crate::study::services::card_memory_state_service::CardMemoryStateService;
use crate::study::services::implementations::default_card_memory_state_service::DefaultCardMemoryStateService;
use crate::study::services::due_elements_service::DueElementsService;
use crate::study::services::implementations::default_card_grading_service::DefaultCardGradingService;
use crate::study::services::implementations::default_due_elements_service::DefaultDueElementsService;
use crate::study::services::fsrs_optimization_service::FsrsOptimizationService;
use crate::study::services::implementations::default_fsrs_optimization_service::DefaultFsrsOptimizationService;
use crate::study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService;
use crate::study::services::implementations::default_learning_asset_scheduling_service::DefaultLearningAssetSchedulingService;
use crate::study::services::implementations::default_study_profile_service::DefaultStudyProfileService;
use crate::study::services::implementations::single_default_profile_post_sync_task::SingleDefaultProfilePostSyncTask;
use crate::study::services::implementations::exclusive_status_post_sync_task::ExclusiveStatusPostSyncTask;
use crate::elements::services::implementations::cards_without_content_post_sync_task::CardsWithoutContentPostSyncTask;
use crate::elements::services::implementations::missing_content_post_sync_task::MissingContentPostSyncTask;
use crate::trash::services::implementations::trashed_subtree_post_sync_task::TrashedSubtreePostSyncTask;
use crate::study::services::profile_resolution_service::ProfileResolutionService;
use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingService;
use crate::study::services::due_spreading_service::DueSpreadingService;
use crate::study::services::element_status_service::ElementStatusService;
use crate::study::services::implementations::default_due_spreading_service::DefaultDueSpreadingService;
use crate::study::services::implementations::default_leech_service::DefaultLeechService;
use crate::study::services::leech_service::LeechService;
use crate::study::services::implementations::default_element_status_service::DefaultElementStatusService;
use crate::study::services::study_profile_service::StudyProfileService;
use crate::{
    backend::clients::amber_backend_client::AmberBackendClient,
    backup::services::{
        backup_service::BackupService,
        implementations::default_backup_service::DefaultBackupService,
    },
    settings::services::{
        implementations::{
            default_settings_dto_provider::DefaultSettingsDtoProvider,
            default_settings_updater::DefaultSettingsUpdater,
            default_system_fonts_provider::DefaultSystemFontsProvider,
        },
        settings_dto_provider::SettingsDtoProvider,
        settings_updater::SettingsUpdater,
        system_fonts_provider::SystemFontsProvider,
    },
    trash::{
        repositories::trash_repository::TrashRepository,
        services::{
            implementations::default_trash_service::DefaultTrashService,
            trash_service::TrashService,
        },
    },
};

pub async fn create_injector<R: tauri::Runtime>(
    app_data_directory: AppDataDirectory,
    app_handle: tauri::AppHandle<R>,
) -> Injector {
    let mut injector = Injector::default();

    let app_handle = Arc::new(app_handle);
    injector.register_singleton(Arc::new(RequestBridge::new(app_handle.clone())));
    injector.register_singleton(app_handle);
    register_scope!(
        injector,
        dyn LexicalJsonConverter,
        TauriLexicalJsonConverter<R>
    );
    register_scope!(
        injector,
        dyn LexicalHtmlConverter,
        TauriLexicalHtmlConverter<R>
    );
    register_scope!(injector, dyn EventManager, TauriEventManager<R>);
    register_scope!(
        injector,
        dyn OcclusionCardContentBuilder,
        TauriOcclusionCardContentBuilder<R>
    );
    register_scope!(
        injector,
        dyn ImportedHtmlConverter,
        TauriImportedHtmlConverter<R>
    );
    register_scope!(injector, dyn SyncFrontend, TauriSyncFrontend<R>);

    #[cfg(not(test))]
    let settings = DiskSettingsRepository::get_or_create_settings(
        &app_data_directory,
        Settings::new(
            app_data_directory.get_path().clone(),
            SettingsProfile::Default,
        ),
    )
    .await
    .expect("Cannot get or create settings");

    #[cfg(test)]
    let settings = Settings::default();

    // Sqlite & Database

    #[cfg(not(test))]
    let (sqlite_pool, sync_clock) = create_sqlite_pool_from_location(&settings.database_location())
        .await
        .expect("Error connecting to Sqlite database");

    #[cfg(test)]
    let (sqlite_pool, sync_clock) = create_sqlite_pool("sqlite::memory:")
        .await
        .expect("Error connecting to Sqlite database");

    let db_pool = DbPool::new(
        sqlite_pool,
        settings.database_location().clone(),
        sync_clock,
    );
    injector.register_singleton(Arc::new(db_pool));
    register_scoped_tx(&mut injector);
    crate::sync::implementations::sqlite_sync_store::register_scoped_pending_buffer(&mut injector);

    // Secret repository

    let secrets_repository: Arc<dyn SecretsRepository> =
        Arc::new(DiskSecretsRepository::new(&app_data_directory));
    injector.register_singleton::<dyn SecretsRepository>(secrets_repository.clone());

    // Backend

    #[cfg(all(debug_assertions, target_os = "android"))]
    let backend_url = Url::parse("http://10.0.2.2:5078").expect("Cannot construct backend url");
    #[cfg(all(debug_assertions, not(target_os = "android")))]
    let backend_url = Url::parse("http://localhost:5078").expect("Cannot construct backend url");
    #[cfg(not(debug_assertions))]
    let backend_url = Url::parse("https://api.amberapp.dev").expect("Cannot construct backend url");

    injector.register_singleton::<dyn AmberBackendClient>(Arc::new(
        AmberBackendHttpClient::new(backend_url, secrets_repository)
            .await
            .expect("Cannot create backend client"),
    ));

    // Local configuration

    register_scope!(
        injector,
        dyn LocalConfigurationRepository,
        SqliteLocalConfigurationRepository
    );
    register_scope!(
        injector,
        dyn SyncedConfigurationRepository,
        SqliteSyncedConfigurationRepository
    );

    // Sync

    register_scope!(
        injector,
        dyn SyncStore,
        crate::sync::implementations::sqlite_sync_store::SqliteSyncStore
    );
    injector.register_singleton(Arc::new(crate::sync::sync_lock::SyncLock::default()));
    injector.register_singleton(Arc::new(
        crate::search::latest_content_search::LatestContentSearch::default(),
    ));
    injector.register_singleton(Arc::new(
        crate::anki_sync::anki_sync_lock::AnkiSyncLock::default(),
    ));
    injector.register_singleton(Arc::new(
        crate::sync::sync_completion::SyncCompletion::default(),
    ));
    register_scope!(
        injector,
        dyn SyncEngine,
        crate::sync::implementations::default_sync_engine::DefaultSyncEngine
    );
    register_post_sync_tasks(&mut injector);

    // Assets

    register_scope!(injector, dyn AssetRepository, SqliteAssetRepository);
    register_scope!(injector, dyn AssetService, DefaultAssetService);

    // Elements

    register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
    register_scope!(
        injector,
        dyn LearningAssetRepository,
        SqliteLearningAssetRepository
    );
    register_scope!(
        injector,
        dyn LearningAssetMarkRepository,
        SqliteLearningAssetMarkRepository
    );
    register_scope!(
        injector,
        dyn RecallCheckpointRepository,
        SqliteRecallCheckpointRepository
    );
    register_scope!(
        injector,
        dyn RecallAttemptRepository,
        SqliteRecallAttemptRepository
    );
    register_scope!(
        injector,
        dyn RecallSectionRepository,
        SqliteRecallSectionRepository
    );
    register_scope!(
        injector,
        dyn RecallCheckpointService,
        DefaultRecallCheckpointService
    );
    register_scope!(
        injector,
        dyn RecallSectionService,
        DefaultRecallSectionService
    );
    register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
    register_scope!(injector, dyn CardRepository, SqliteCardRepository);
    register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);

    register_scope!(
        injector,
        dyn ElementIndexService,
        DefaultElementIndexService
    );
    register_scope!(injector, dyn ElementTreeService, DefaultElementTreeService);
    register_scope!(injector, dyn ElementMoveService, DefaultElementMoveService);
    register_scope!(injector, dyn PriorityService, DefaultPriorityService);
    register_scope!(
        injector,
        dyn PdfHighlightsService,
        DefaultPdfHighlightsService
    );
    register_scope!(
        injector,
        dyn ElementDetailsService,
        DefaultElementDetailsService
    );

    // Trash

    register_scope!(injector, dyn TrashRepository, SqliteTrashRepository);
    register_scope!(injector, dyn TrashService, DefaultTrashService);

    // Study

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
        dyn CardReviewRepository,
        SqliteCardReviewRepository
    );
    register_scope!(
        injector,
        dyn CardReviewLogRepository,
        SqliteCardReviewLogRepository
    );
    register_scope!(
        injector,
        dyn LearningAssetReviewRepository,
        SqliteLearningAssetReviewRepository
    );
    register_scope!(
        injector,
        dyn LearningAssetDeferralRepository,
        SqliteLearningAssetDeferralRepository
    );
    register_scope!(
        injector,
        dyn LearningAssetReviewLogRepository,
        SqliteLearningAssetReviewLogRepository
    );
    register_scope!(injector, dyn DueElementsService, DefaultDueElementsService);
    register_scope!(injector, dyn CardGradingService, DefaultCardGradingService);
    register_scope!(injector, dyn LeechService, DefaultLeechService);
    register_scope!(
        injector,
        dyn LearningAssetSchedulingService,
        DefaultLearningAssetSchedulingService
    );
    register_scope!(
        injector,
        dyn DueSpreadingService,
        DefaultDueSpreadingService
    );
    register_scope!(
        injector,
        dyn ElementStatusService,
        DefaultElementStatusService
    );
    register_scope!(
        injector,
        dyn CardMemoryStateService,
        DefaultCardMemoryStateService
    );
    register_scope!(
        injector,
        dyn StudyProfileService,
        DefaultStudyProfileService
    );
    register_scope!(
        injector,
        dyn FsrsOptimizationService,
        DefaultFsrsOptimizationService
    );
    register_scope!(
        injector,
        dyn ElementCreationService,
        DefaultElementCreationService
    );
    register_scope!(injector, dyn AnkiImportService, DefaultAnkiImportService);
    register_scope!(injector, dyn AnkiConnectClient, HttpAnkiConnectClient);
    register_scope!(injector, dyn AnkiSyncService, DefaultAnkiSyncService);
    register_scope!(injector, dyn AnkiSyncRepository, SqliteAnkiSyncRepository);
    register_scope!(
        injector,
        dyn AnkiCardLinkRepository,
        SqliteAnkiCardLinkRepository
    );
    register_scope!(
        injector,
        dyn ElementContentService,
        DefaultElementContentService
    );
    register_scope!(
        injector,
        dyn ElementNamingService,
        DefaultElementNamingService
    );
    register_scope!(
        injector,
        dyn LearningAssetPartsService,
        DefaultLearningAssetPartsService
    );

    // Bibliographical sources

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

    // Image occlusion

    register_scope!(
        injector,
        dyn ImageOcclusionRepository,
        SqliteImageOcclusionRepository
    );
    register_scope!(
        injector,
        dyn ImageOcclusionService,
        DefaultImageOcclusionService
    );

    // Saved queries

    register_scope!(
        injector,
        dyn SavedQueryRepository,
        SqliteSavedQueryRepository
    );
    register_scope!(injector, dyn SavedQueryService, DefaultSavedQueryService);

    // Search

    register_scope!(injector, dyn SearchRepository, SqliteSearchRepository);
    register_scope!(injector, dyn SearchService, DefaultSearchService);
    register_scope!(
        injector,
        dyn ContentSearchRepository,
        SqliteContentSearchRepository
    );
    register_scope!(
        injector,
        dyn ContentSearchService,
        DefaultContentSearchService
    );

    // Statistics

    register_scope!(
        injector,
        dyn StatisticsRepository,
        SqliteStatisticsRepository
    );
    register_scope!(injector, dyn StatisticsService, DefaultStatisticsService);

    // Settings

    injector.register_singleton(Arc::new(Mutex::new(settings)));
    register_scope!(
        injector,
        dyn SettingsDtoProvider,
        DefaultSettingsDtoProvider
    );
    register_scope!(injector, dyn SettingsUpdater, DefaultSettingsUpdater);
    register_scope!(injector, dyn SettingsRepository, DiskSettingsRepository);
    register_scope!(
        injector,
        dyn SystemFontsProvider,
        DefaultSystemFontsProvider
    );

    // Backup

    register_scope!(injector, dyn BackupService, DefaultBackupService);

    // AI

    injector.register_singleton(Arc::new(AiState::default()));
    injector.register_singleton(Arc::new(ChatGptState::default()));
    injector.register_singleton(Arc::new(LocalAppLocator::default()));
    register_scope!(injector, dyn ChatGptAuthClient, HttpChatGptAuthClient);
    register_scope!(
        injector,
        dyn ChatGptAuthenticator,
        DefaultChatGptAuthenticator
    );
    register_scope!(injector, dyn AiRepository, SqliteAiRepository);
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
    register_scope!(injector, dyn AiPromptRepository, SqliteAiPromptRepository);
    register_scope!(injector, dyn AiPromptService, DefaultAiPromptService);
    register_scope!(injector, dyn AiClientProvider, DefaultAiClientProvider);
    register_scope!(injector, dyn ChatTitler, DefaultChatTitler);
    register_scope!(injector, dyn ElementReader, DefaultElementReader);
    register_scope!(injector, dyn RecallCoach, DefaultRecallCoach);
    register_scope!(injector, dyn ChatBrancher, DefaultChatBrancher);
    register_scope!(injector, dyn AgentProvider, DefaultAgentProvider);
    register_scope!(injector, dyn PictureAttacher, DefaultPictureAttacher);
    register_scope!(injector, dyn AiStreamer, DefaultAiStreamer);
    register_scope!(injector, dyn ToolsProvider, DefaultToolsProvider);
    register_scope!(
        injector,
        dyn ToolApprovalResolver,
        DefaultToolApprovalResolver
    );
    register_scope!(injector, dyn DocumentUploader, DefaultDocumentUploader);

    // Auth

    register_scope!(injector, dyn Authenticator, DefaultAuthenticator);
    register_scope!(
        injector,
        dyn DatabaseConnectionManager,
        SqliteDatabaseConnectionManager
    );
    register_scope!(injector, dyn TransactionManager, SqliteTransactionManager);

    // Other

    injector.register_singleton(Arc::new(app_data_directory.clone()));

    injector
}

fn register_post_sync_tasks(injector: &mut Injector) {
    register_scope!(injector, SingleDefaultProfilePostSyncTask);
    register_scope!(injector, TrashedSubtreePostSyncTask);
    register_scope!(injector, ExclusiveStatusPostSyncTask);
    register_scope!(injector, MissingContentPostSyncTask);
    register_scope!(injector, CardsWithoutContentPostSyncTask);

    injector.register_scope_factory::<PostSyncTasks>(|scope| {
        Box::pin(async move {
            let tasks: Vec<Arc<dyn PostSyncTask>> = vec![
                scope.resolve::<SingleDefaultProfilePostSyncTask>().await,
                scope.resolve::<TrashedSubtreePostSyncTask>().await,
                scope.resolve::<ExclusiveStatusPostSyncTask>().await,
                scope.resolve::<MissingContentPostSyncTask>().await,
                scope.resolve::<CardsWithoutContentPostSyncTask>().await,
            ];
            Arc::new(PostSyncTasks::new(tasks))
        })
    });
}

pub fn register_scoped_tx(injector: &mut Injector) {
    injector.register_scope_factory::<DbTransaction>(|scope| {
        Box::pin(async move {
            let db_pool = scope.resolve::<DbPool>().await;
            let pool = db_pool.pool().await;
            let tx = pool.begin().await.expect("Cannot create a new transaction");
            let db_transaction = DbTransaction::new(Mutex::new(tx));
            Arc::new(db_transaction)
        })
    });
}

#[cfg(test)]
mod tests {
    use crate::{
        ai_integration::clients::mock_client::MockClient, test_utils::create_temp_directory,
    };

    use super::*;

    #[tokio::test]
    pub async fn validate_created_injector() {
        // Arrange

        let app_data_directory = AppDataDirectory::new(create_temp_directory().await);
        let app_handle = tauri::test::mock_app().handle().clone();
        let mut injector = create_injector(app_data_directory, app_handle).await;

        // Needed for testing.
        injector.register_singleton(Arc::new(MockClient::default()));

        // Act & Assert

        injector.validate().await;
    }
}
