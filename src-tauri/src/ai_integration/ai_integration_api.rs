use std::sync::Arc;

use base64::{Engine as _, engine::general_purpose::STANDARD};

use crate::recall::value_objects::recall_feedback::RecallFeedback;
use crate::{
    ai_integration::{
        ai_state::AiState,
        chat_gpt_state::ChatGptState,
        clients::{
            antigravity, claude_code,
            local_apps::{error::LocalAppError, local_app::LocalApp, locator::LocalAppLocator},
        },
        dto::{
            ai_prompt_request_dto::AiPromptRequestDto, ai_prompt_response_dto::AiPromptResponseDto,
            attach_ai_picture_request_dto::AttachAiPictureRequestDto,
            chat_response_dto::ChatResponseDto, local_app_status_dto::LocalAppStatusDto,
            message_response_dto::MessageResponseDto, recall_coach_dto::RecallFeedbackRequestDto,
            resolve_tool_approval_request_dto::ResolveToolApprovalRequestDto,
            stream_ai_request_dto::StreamAiRequestDto,
            upload_document_request_dto::UploadDocumentRequestDto,
        },
        entities::{
            chat::Chat, context_snippet::group_snippets_by_message, message::MessageContent,
            message_picture::group_pictures_by_message,
        },
        repositories::ai_repository::AiRepository,
        services::{
            ai_prompt_service::AiPromptService,
            ai_streamer::{AiStreamer, StreamLlmResponseEvent},
            chat_brancher::ChatBrancher,
            chat_gpt_authenticator::ChatGptAuthenticator,
            chat_titler::ChatTitler,
            document_uploader::{DocumentUploader, UploadOutcome},
            picture_attacher::PictureAttacher,
            recall_coach::RecallCoach,
            tool_approval_resolver::ToolApprovalResolver,
        },
        tools::app_tools::ToolCallDescription,
        value_objects::ai_model::AiModel,
    },
    assets::value_objects::asset_id::AssetId,
    common::api_error::ApiError,
    infrastructure::extensions::unit_of_work::UnitOfWorkExt,
};
use injector::injector::Injector;
use tauri::{State, ipc::Channel};
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

use crate::infrastructure::extensions::write_scope::WriteScopeExt;

#[tauri::command]
pub async fn stream_ai_response(
    injector: State<'_, Arc<Injector>>,
    on_event: Channel<StreamLlmResponseEvent>,
    request: StreamAiRequestDto,
) -> Result<(), ApiError> {
    let scope = injector.start_scope();

    let result = scope
        .resolve::<dyn AiStreamer>()
        .await
        .stream(
            request,
            Arc::new(move |event| {
                on_event.send(event)?;
                Ok(())
            }),
        )
        .await;

    scope.save_changes().await?;

    result.map_err(ApiError::from)
}

#[tauri::command]
pub async fn create_ai_chat(
    injector: State<'_, Arc<Injector>>,
    title: String,
) -> Result<Chat, ApiError> {
    let scope = injector.start_scope();
    let chat = Chat::new(None, title);
    scope
        .resolve::<dyn AiRepository>()
        .await
        .upsert_chat(&chat)
        .await?;
    scope.save_changes().await?;
    Ok(chat)
}

#[tauri::command]
pub async fn branch_ai_chat(
    injector: State<'_, Arc<Injector>>,
    chat_id: Uuid,
    message_id: Uuid,
) -> Result<Chat, ApiError> {
    let scope = injector.start_scope();
    let branch = scope
        .resolve::<dyn ChatBrancher>()
        .await
        .branch_chat(chat_id, message_id)
        .await?;
    scope.save_changes().await?;
    Ok(branch)
}

#[tauri::command]
pub async fn stop_ai_generation(injector: State<'_, Arc<Injector>>) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    let state = scope.resolve::<AiState>().await;
    state.cancel_generation();
    Ok(())
}

#[tauri::command]
pub async fn resolve_tool_approval(
    injector: State<'_, Arc<Injector>>,
    dto: ResolveToolApprovalRequestDto,
) -> Result<MessageResponseDto, ApiError> {
    let scope = injector.start_scope();
    let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;
    let message = resolver.resolve(dto.message_id, dto.decision).await?;
    scope.save_changes().await?;
    let description = match message.content() {
        MessageContent::ToolCall(tool_call) => resolver.describe(tool_call).await?,
        _ => ToolCallDescription::default(),
    };
    Ok(MessageResponseDto::new(
        message,
        Vec::new(),
        Vec::new(),
        description,
    ))
}

#[tauri::command]
pub async fn get_all_ai_chats_sorted_by_date_desc(
    injector: State<'_, Arc<Injector>>,
) -> Result<Vec<ChatResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let chats = scope
        .resolve::<dyn AiRepository>()
        .await
        .get_all_chats_sorted_by_last_activity_desc()
        .await?;
    Ok(chats
        .into_iter()
        .map(|(chat, last_activity_date)| ChatResponseDto::new(chat, last_activity_date))
        .collect())
}

#[tauri::command]
pub async fn delete_ai_chat(injector: State<'_, Arc<Injector>>, id: Uuid) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    scope
        .resolve::<dyn AiRepository>()
        .await
        .delete_chat(id)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn get_chat_messages_ordered(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
) -> Result<Vec<MessageResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let ai_repository = scope.resolve::<dyn AiRepository>().await;
    let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;
    let messages = ai_repository.get_chat_messages_ordered(id).await?;
    let mut context_snippets_by_message =
        group_snippets_by_message(ai_repository.get_context_snippets_for_chat(id).await?);

    let mut pictures_by_message =
        group_pictures_by_message(ai_repository.get_pictures_for_chat(id).await?);

    let descriptions = resolver.describe_all(&messages).await?;

    Ok(messages
        .into_iter()
        .zip(descriptions)
        .map(|(message, description)| {
            let context_snippets = context_snippets_by_message
                .remove(&message.id())
                .unwrap_or_default();
            let pictures = pictures_by_message
                .remove(&message.id())
                .unwrap_or_default();
            MessageResponseDto::new(message, context_snippets, pictures, description)
        })
        .collect())
}

#[tauri::command]
pub async fn generate_ai_chat_title(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
) -> Result<Option<String>, ApiError> {
    // The scope closes before the model is asked, so no read stays open while it answers.
    let job = {
        let scope = injector.start_scope();
        scope
            .resolve::<dyn ChatTitler>()
            .await
            .prepare_title(id)
            .await?
    };
    let Some(job) = job else { return Ok(None) };
    let title = job.run().await?;

    let scope = injector.start_write_scope().await?;
    let saved = scope
        .resolve::<dyn ChatTitler>()
        .await
        .save_title(&job, &title)
        .await?;
    scope.save_changes().await?;
    Ok(saved.then_some(title))
}

#[tauri::command]
pub async fn rename_ai_chat(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
    new_title: String,
) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    let ai_repository = scope.resolve::<dyn AiRepository>().await;
    let mut chat = ai_repository.get_chat_by_id(id).await?;
    chat.set_title(new_title);
    ai_repository.upsert_chat(&chat).await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn upload_document(
    injector: State<'_, Arc<Injector>>,
    dto: UploadDocumentRequestDto,
) -> Result<UploadOutcome, ApiError> {
    let bytes = STANDARD
        .decode(dto.bytes_base64)
        .map_err(|_| ApiError::new("The file could not be read.".to_string()))?;
    let scope = injector.start_scope();
    let outcome = scope
        .resolve::<dyn DocumentUploader>()
        .await
        .upload_document(dto.file_name, bytes, dto.chat_id)
        .await?;
    scope.save_changes().await?;
    Ok(outcome)
}

/// Stores a picture to send with a prompt, returning the asset's id.
#[tauri::command]
pub async fn attach_ai_picture(
    injector: State<'_, Arc<Injector>>,
    dto: AttachAiPictureRequestDto,
) -> Result<AssetId, ApiError> {
    // A plain scope, as the picture is shrunk before anything is written.
    let scope = injector.start_scope();
    let id = scope
        .resolve::<dyn PictureAttacher>()
        .await
        .attach(&dto.src)
        .await?;
    scope.save_changes().await?;
    Ok(id)
}

#[tauri::command]
pub async fn list_ai_prompts(
    injector: State<'_, Arc<Injector>>,
) -> Result<Vec<AiPromptResponseDto>, ApiError> {
    let scope = injector.start_scope();
    let prompts = scope
        .resolve::<dyn AiPromptService>()
        .await
        .list_prompts()
        .await?;
    Ok(prompts.into_iter().map(AiPromptResponseDto::from).collect())
}

#[tauri::command]
pub async fn create_ai_prompt(
    injector: State<'_, Arc<Injector>>,
    dto: AiPromptRequestDto,
) -> Result<AiPromptResponseDto, ApiError> {
    let scope = injector.start_scope();
    let prompt = scope
        .resolve::<dyn AiPromptService>()
        .await
        .create_prompt(dto.name, dto.content)
        .await?;
    scope.save_changes().await?;
    Ok(prompt.into())
}

#[tauri::command]
pub async fn update_ai_prompt(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
    dto: AiPromptRequestDto,
) -> Result<AiPromptResponseDto, ApiError> {
    let scope = injector.start_scope();
    let prompt = scope
        .resolve::<dyn AiPromptService>()
        .await
        .update_prompt(id, dto.name, dto.content)
        .await?;
    scope.save_changes().await?;
    Ok(prompt.into())
}

#[tauri::command]
pub async fn delete_ai_prompt(
    injector: State<'_, Arc<Injector>>,
    id: Uuid,
) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    scope
        .resolve::<dyn AiPromptService>()
        .await
        .delete_prompt(id)
        .await?;
    scope.save_changes().await?;
    Ok(())
}

#[tauri::command]
pub async fn get_recall_feedback(
    injector: State<'_, Arc<Injector>>,
    dto: RecallFeedbackRequestDto,
) -> Result<RecallFeedback, ApiError> {
    // The scope closes before the model is asked, so no read stays open while it answers.
    let job = {
        let scope = injector.start_scope();
        scope
            .resolve::<dyn RecallCoach>()
            .await
            .prepare_feedback(dto)
            .await?
    };
    Ok(job.run().await?)
}

#[tauri::command]
pub async fn sign_in_to_chat_gpt<R: tauri::Runtime>(
    app_handle: tauri::AppHandle<R>,
    injector: State<'_, Arc<Injector>>,
) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    scope
        .resolve::<dyn ChatGptAuthenticator>()
        .await
        .sign_in(&|url| Ok(app_handle.opener().open_url(url, None::<&str>)?))
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn sign_out_of_chat_gpt(injector: State<'_, Arc<Injector>>) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    scope
        .resolve::<dyn ChatGptAuthenticator>()
        .await
        .sign_out()
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn list_chat_gpt_models(
    injector: State<'_, Arc<Injector>>,
) -> Result<Vec<AiModel>, ApiError> {
    let scope = injector.start_scope();
    let models = scope
        .resolve::<dyn ChatGptAuthenticator>()
        .await
        .list_models()
        .await?;
    Ok(models)
}

#[tauri::command]
pub async fn cancel_chat_gpt_sign_in(injector: State<'_, Arc<Injector>>) -> Result<(), ApiError> {
    let scope = injector.start_scope();
    scope.resolve::<ChatGptState>().await.cancel_sign_in();
    Ok(())
}

#[tauri::command]
pub async fn get_local_app_status(
    injector: State<'_, Arc<Injector>>,
    app: LocalApp,
) -> Result<LocalAppStatusDto, ApiError> {
    let scope = injector.start_scope();
    let locator = scope.resolve::<LocalAppLocator>().await;
    let program = match locator.find_again(app).await {
        Err(LocalAppError::NotInstalled(_)) => return Ok(LocalAppStatusDto::default()),
        program => program?,
    };
    Ok(match app {
        LocalApp::ClaudeCode => claude_code::status::status(&program).await?,
        LocalApp::Antigravity => antigravity::models::status(&program).await?,
    })
}

#[tauri::command]
pub async fn list_local_app_models(
    injector: State<'_, Arc<Injector>>,
    app: LocalApp,
) -> Result<Vec<AiModel>, ApiError> {
    let scope = injector.start_scope();
    let program = scope.resolve::<LocalAppLocator>().await.get(app).await?;
    Ok(match app {
        LocalApp::ClaudeCode => claude_code::models::list_models(&program).await?,
        LocalApp::Antigravity => antigravity::models::list_models(&program).await?,
    })
}
