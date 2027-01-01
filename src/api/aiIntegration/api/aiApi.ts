import { Channel, invoke } from "@tauri-apps/api/core";
import AiModelDto from "../dto/aiModelDto";
import LocalAppStatusDto, { LocalApp } from "../dto/localAppStatusDto";
import AiPromptDto from "../dto/aiPromptDto";
import AiPromptRequestDto from "../dto/aiPromptRequestDto";
import AttachAiPictureRequestDto from "../dto/attachAiPictureRequestDto";
import ChatDto from "../dto/chatDto";
import ChatResponseDto from "../dto/chatResponseDto";
import MessageDto from "../dto/messageDto";
import {
	RecallFeedbackDto,
	RecallFeedbackRequestDto,
} from "../dto/recallCoachDto";
import ResolveToolApprovalRequestDto from "../dto/resolveToolApprovalRequestDto";
import StreamAiRequestDto from "../dto/streamAiRequestDto";
import StreamLlmResponseEventDto from "../dto/streamLlmResponseEventDto";
import UploadDocumentRequestDto from "../dto/uploadDocumentRequestDto";
import UploadOutcomeDto from "../dto/uploadOutcomeDto";

export function streamAiResponse(
	onEvent: Channel<StreamLlmResponseEventDto>,
	request: StreamAiRequestDto,
): Promise<void> {
	return invoke("stream_ai_response", { onEvent, request });
}

export function createAiChat(title: string): Promise<ChatDto> {
	return invoke("create_ai_chat", { title });
}

export function branchAiChat(
	chatId: string,
	messageId: string,
): Promise<ChatDto> {
	return invoke("branch_ai_chat", { chatId, messageId });
}

export function stopAiGeneration(): Promise<void> {
	return invoke("stop_ai_generation");
}

export function resolveToolApproval(
	dto: ResolveToolApprovalRequestDto,
): Promise<MessageDto> {
	return invoke("resolve_tool_approval", { dto });
}

export function getAllAiChatsSortedByDateDesc(): Promise<ChatResponseDto[]> {
	return invoke("get_all_ai_chats_sorted_by_date_desc");
}

export function deleteAiChat(id: string): Promise<void> {
	return invoke("delete_ai_chat", { id });
}

export function getChatMessagesOrdered(id: string): Promise<MessageDto[]> {
	return invoke("get_chat_messages_ordered", { id });
}

export function generateAiChatTitle(id: string): Promise<string | null> {
	return invoke("generate_ai_chat_title", { id });
}

export function renameAiChat(id: string, newTitle: string): Promise<void> {
	return invoke("rename_ai_chat", { id, newTitle });
}

export function uploadDocument(
	dto: UploadDocumentRequestDto,
): Promise<UploadOutcomeDto> {
	return invoke("upload_document", { dto });
}

/** Stores a picture as the AI can be sent it, returning its asset id. */
export function attachAiPicture(
	dto: AttachAiPictureRequestDto,
): Promise<string> {
	return invoke("attach_ai_picture", { dto });
}

export function listAiPrompts(): Promise<AiPromptDto[]> {
	return invoke("list_ai_prompts");
}

export function createAiPrompt(dto: AiPromptRequestDto): Promise<AiPromptDto> {
	return invoke("create_ai_prompt", { dto });
}

export function updateAiPrompt(
	id: string,
	dto: AiPromptRequestDto,
): Promise<AiPromptDto> {
	return invoke("update_ai_prompt", { id, dto });
}

export function deleteAiPrompt(id: string): Promise<void> {
	return invoke("delete_ai_prompt", { id });
}

export function getRecallFeedback(
	dto: RecallFeedbackRequestDto,
): Promise<RecallFeedbackDto> {
	return invoke("get_recall_feedback", { dto });
}

/** Signs in through the browser; resolves once the user is done there. */
export function signInToChatGpt(): Promise<void> {
	return invoke("sign_in_to_chat_gpt");
}

/** Ends a sign-in still waiting for the browser, which then resolves. */
export function cancelChatGptSignIn(): Promise<void> {
	return invoke("cancel_chat_gpt_sign_in");
}

export function signOutOfChatGpt(): Promise<void> {
	return invoke("sign_out_of_chat_gpt");
}

export function listChatGptModels(): Promise<AiModelDto[]> {
	return invoke("list_chat_gpt_models");
}

export function getLocalAppStatus(app: LocalApp): Promise<LocalAppStatusDto> {
	return invoke("get_local_app_status", { app });
}

export function listLocalAppModels(app: LocalApp): Promise<AiModelDto[]> {
	return invoke("list_local_app_models", { app });
}
