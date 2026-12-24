use std::path::PathBuf;
use std::sync::Arc;

use crate::recall::value_objects::recall_feedback::RecallFeedback;
use crate::{
    ai_integration::{
        ai_state::AiState,
        dto::{
            ai_prompt_request_dto::AiPromptRequestDto, ai_prompt_response_dto::AiPromptResponseDto,
            chat_response_dto::ChatResponseDto, message_response_dto::MessageResponseDto,
            recall_coach_dto::RecallFeedbackRequestDto,
            resolve_tool_approval_request_dto::ResolveToolApprovalRequestDto,
            stream_ai_request_dto::StreamAiRequestDto,
        },
        entities::{
            chat::Chat, context_snippet::group_snippets_by_message, message::MessageContent,
        },
        repositories::ai_repository::AiRepository,
        services::{
            ai_prompt_service::AiPromptService,
            ai_streamer::{AiStreamer, StreamLlmResponseEvent},
            chat_brancher::ChatBrancher,
            chat_titler::ChatTitler,
            document_uploader::{DocumentUploader, UploadOutcome},
            recall_coach::RecallCoach,
            tool_approval_resolver::ToolApprovalResolver,
        },
        tools::app_tools::ToolCallDescription,
    },
    common::api_error::ApiError,
    infrastructure::extensions::unit_of_work::UnitOfWorkExt,
};
use injector::injector::Injector;
use tauri::{State, ipc::Channel};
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
    Ok(MessageResponseDto::new(message, Vec::new(), description))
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

    let mut responses = Vec::with_capacity(messages.len());
    for message in messages {
        let context_snippets = context_snippets_by_message
            .remove(&message.id())
            .unwrap_or_default();
        let description = match message.content() {
            MessageContent::ToolCall(tool_call) => resolver.describe(tool_call).await?,
            _ => ToolCallDescription::default(),
        };
        responses.push(MessageResponseDto::new(
            message,
            context_snippets,
            description,
        ));
    }
    Ok(responses)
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
    path: String,
    chat_id: Uuid,
) -> Result<UploadOutcome, ApiError> {
    let scope = injector.start_scope();
    let outcome = scope
        .resolve::<dyn DocumentUploader>()
        .await
        .upload_document(PathBuf::from(path), chat_id)
        .await?;
    scope.save_changes().await?;
    Ok(outcome)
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
