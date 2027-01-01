import {
	Dispatch,
	RefObject,
	SetStateAction,
	useCallback,
	useState,
} from "react";
import { Channel } from "@tauri-apps/api/core";
import {
	generateAiChatTitle,
	getChatMessagesOrdered,
	stopAiGeneration,
	streamAiResponse,
} from "../../../api/aiIntegration/api/aiApi";
import StreamLlmResponseEventDto from "../../../api/aiIntegration/dto/streamLlmResponseEventDto";
import MessageDto from "../../../api/aiIntegration/dto/messageDto";
import ChatResponseDto, {
	toChatResponseDto,
} from "../../../api/aiIntegration/dto/chatResponseDto";
import { CallApiFn } from "../../../hooks/useApi";
import { ElementId } from "../../../types/elements/elementId";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	clearAiContext,
	MAX_AI_PICTURES,
} from "../../../stores/aiContext/aiContextReducer";
import { restoreAiContextAction } from "../../../stores/aiContext/aiContextActions";
import {
	selectAiContextPictures,
	selectAiContextSnippets,
} from "../../../stores/aiContext/aiContextSelectors";
import { saveOpenEditors } from "../../ElementViewer/utils/saveOpenEditors";
import { measureViewedBlocks } from "../utils/measureViewedBlocks";
import { StreamingToolMessage } from "../utils/buildDisplayMessages";

interface UseAiStreamingParams {
	selectedChatId: string | null;
	setSelectedChatId: Dispatch<SetStateAction<string | null>>;
	setChats: Dispatch<SetStateAction<ChatResponseDto[]>>;
	setMessages: Dispatch<SetStateAction<MessageDto[]>>;
	activeChatIdRef: RefObject<string | null>;
	refreshChats: () => Promise<void>;
	callApi: CallApiFn;
	/** Clears the chat's shared error, which a new prompt makes stale. */
	clearErrorMessage: () => void;
	currentElementId: ElementId | null;
	contextSnippets: string[];
}

/** The reply being generated, kept until the messages it leaves are loaded. */
interface AiStream {
	/** The chat it belongs to, as it's only shown while that's the open one. */
	chatId: string | null;
	prompt: string;
	contextSnippets: string[];
	pictures: string[];
	/** The reply's text since its last tool call. */
	text: string;
	toolMessages: StreamingToolMessage[];
}

/** Why some pictures weren't seen by the AI, or not kept for the next message. */
interface PicturesNotice {
	chatId: string | null;
	text: string;
}

interface FailedPrompt {
	text: string;
	/** What it was about, when that wasn't simply the open element. */
	elementId: ElementId | null | undefined;
}

/** Sends prompts and streams the assistant's response for the chat managed by `useAiChats`. */
export default function useAiStreaming({
	selectedChatId,
	setSelectedChatId,
	setChats,
	setMessages,
	activeChatIdRef,
	refreshChats,
	callApi,
	clearErrorMessage,
	currentElementId,
	contextSnippets,
}: UseAiStreamingParams) {
	const dispatch = useAppDispatch();
	const aiContextSnippets = useAppSelector(selectAiContextSnippets);
	const aiContextPictures = useAppSelector(selectAiContextPictures);
	const [stream, setStream] = useState<AiStream | null>(null);
	const [streamError, setStreamError] = useState<string | null>(null);
	const [picturesNotice, setPicturesNotice] = useState<PicturesNotice | null>(
		null,
	);
	const [failed, setFailed] = useState<FailedPrompt | null>(null);
	// Changes with each failure, as the same prompt may fail again.
	const [restoreKey, setRestoreKey] = useState(0);

	const titleChat = useCallback(
		async (chatId: string) => {
			try {
				const title = await generateAiChatTitle(chatId);
				if (!title) return;
				setChats(prev =>
					prev.map(chat =>
						chat.id === chatId ? { ...chat, title } : chat,
					),
				);
			} catch (e) {
				// The chat keeps the start of its prompt as its title, so it's not worth an alert.
				// eslint-disable-next-line no-console
				console.error("Failed to title the chat", e);
			}
		},
		[setChats],
	);

	const sendPrompt = useCallback(
		// `ownElementId` is what the chat's tools act on; the open element unless the prompt is about another.
		// `withContext` is off for a prompt not written in the chat's box, whose snippets and pictures are for the one written there.
		async (
			prompt: string,
			ownElementId?: ElementId | null,
			withContext = true,
		) => {
			const elementId =
				ownElementId === undefined ? currentElementId : ownElementId;
			// Before anything is awaited, as the reader may scroll on.
			const viewedBlocks = dispatch(measureViewedBlocks(elementId));
			setStreamError(null);
			setPicturesNotice(null);
			clearErrorMessage();
			const sentSnippets = withContext ? contextSnippets : [];
			const pictures = withContext ? aiContextPictures : [];
			setStream({
				chatId: selectedChatId,
				prompt,
				contextSnippets: sentSnippets,
				pictures,
				text: "",
				toolMessages: [],
			});

			const snippetsToRestore = withContext ? aiContextSnippets : [];
			if (withContext) dispatch(clearAiContext());

			// Read in `onFinally` below, before state set by the channel
			// handler or the catch has re-rendered.
			let hasFailed = false;
			// The prompt is saved with the first tool call, so sending it again would repeat it.
			let isPromptSaved = false;
			let text = "";
			// Kept apart from the open chat, as the user may switch to another meanwhile.
			let streamedChatId = selectedChatId;

			const updateStream = (
				chatId: string,
				newMessages: StreamingToolMessage[] = [],
			) =>
				setStream(
					prev =>
						prev && {
							...prev,
							chatId,
							text,
							toolMessages: [
								...prev.toolMessages,
								...newMessages,
							],
						},
				);

			const channel = new Channel<StreamLlmResponseEventDto>();
			channel.onmessage = event => {
				if (event.event === "createdChat") {
					activeChatIdRef.current = event.data.id;
					streamedChatId = event.data.id;
					setSelectedChatId(event.data.id);
					updateStream(event.data.id);
					setChats(prev => [toChatResponseDto(event.data), ...prev]);
				} else if (event.event === "inProgress") {
					text += event.data.text;
					updateStream(event.data.chatId);
				} else if (event.event === "toolCall") {
					isPromptSaved = true;
					const { chatId, toolCall, ...call } = event.data;
					// What was written before the call stays above it.
					const textBefore: StreamingToolMessage[] = text.trim()
						? [
								{
									id: `streaming-text-${toolCall.id}`,
									content: { type: "assistant", value: text },
								},
							]
						: [];
					text = "";
					updateStream(chatId, [
						...textBefore,
						{
							...call,
							id: `streaming-tool-call-${toolCall.id}`,
							content: { type: "toolCall", value: toolCall },
						},
					]);
				} else if (event.event === "toolResult") {
					const { chatId, toolResult } = event.data;
					updateStream(chatId, [
						{
							id: `streaming-tool-result-${toolResult.id}`,
							content: { type: "toolResult", value: toolResult },
						},
					]);
				} else if (event.event === "picturesRefused") {
					setPicturesNotice({
						chatId: event.data.chatId,
						text: "The provider refused this chat's pictures, so the AI answered without seeing them. Another model may take them.",
					});
				} else if (event.event === "error") {
					hasFailed = true;
					setStreamError(event.data);
				}
			};

			await callApi(
				async () => {
					try {
						// The AI reads the open element as it's saved.
						if (elementId) await saveOpenEditors();
						await streamAiResponse(channel, {
							prompt,
							chatId: selectedChatId,
							elementId,
							contextSnippets: sentSnippets,
							pictures,
							viewedBlocks,
						});
					} catch (e) {
						hasFailed = true;
						throw e;
					}
				},
				async () => {
					try {
						// The open chat, which may not be the one that was sent to.
						const chatId = activeChatIdRef.current;
						if (chatId) {
							const msgs = await getChatMessagesOrdered(chatId);
							if (activeChatIdRef.current === chatId)
								setMessages(msgs);
						}
					} finally {
						// Only now, in the same render as its saved messages, or the turn would be gone meanwhile.
						setStream(null);
						if (hasFailed) setPicturesNotice(null);
						if (hasFailed && !isPromptSaved) {
							setFailed({
								text: prompt,
								elementId: ownElementId,
							});
							setRestoreKey(k => k + 1);
							const dropped = dispatch(
								restoreAiContextAction({
									snippets: snippetsToRestore,
									pictures,
								}),
							);
							if (dropped > 0)
								setPicturesNotice({
									chatId: streamedChatId,
									text: `You can send up to ${MAX_AI_PICTURES} pictures at once, so the last ${dropped === 1 ? "one" : dropped} you added ${dropped === 1 ? "was" : "were"} removed.`,
								});
						}
					}
					await refreshChats();
					if (streamedChatId && !hasFailed)
						void titleChat(streamedChatId);
				},
			);
		},
		[
			activeChatIdRef,
			aiContextPictures,
			aiContextSnippets,
			callApi,
			clearErrorMessage,
			contextSnippets,
			currentElementId,
			dispatch,
			refreshChats,
			selectedChatId,
			setChats,
			setMessages,
			setSelectedChatId,
			titleChat,
		],
	);

	const clearStreamError = useCallback(() => setStreamError(null), []);
	const clearPicturesNotice = useCallback(() => setPicturesNotice(null), []);

	const stopGeneration = useCallback(async () => {
		await stopAiGeneration();
	}, []);

	// Only surfaced while the chat it was sent to is open.
	const shown = stream?.chatId === selectedChatId ? stream : null;

	return {
		pendingHumanText: shown?.prompt ?? null,
		pendingContextSnippets: shown?.contextSnippets ?? null,
		pendingPictures: shown?.pictures ?? null,
		streamingAssistantText: shown?.text ?? null,
		streamingToolMessages: shown?.toolMessages ?? [],
		isStreaming: stream !== null,
		streamError,
		clearStreamError,
		picturesNotice:
			picturesNotice?.chatId === selectedChatId
				? picturesNotice.text
				: null,
		clearPicturesNotice,
		failedPrompt: failed?.text ?? null,
		failedElementId: failed?.elementId,
		restoreKey,
		sendPrompt,
		stopGeneration,
	};
}
