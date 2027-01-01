import {
	Dispatch,
	RefObject,
	SetStateAction,
	useCallback,
	useState,
	useRef,
} from "react";
import {
	createAiChat,
	deleteAiChat,
	getChatMessagesOrdered,
	renameAiChat,
	uploadDocument,
} from "../../../api/aiIntegration/api/aiApi";
import MessageDto from "../../../api/aiIntegration/dto/messageDto";
import ChatResponseDto, {
	toChatResponseDto,
} from "../../../api/aiIntegration/dto/chatResponseDto";
import { blobToBase64 } from "../../../utils/blobToDataUri";
import { throwErrors } from "../../../utils/throwErrors";

interface UseAiDocumentUploadParams {
	selectedChatId: string | null;
	setSelectedChatId: Dispatch<SetStateAction<string | null>>;
	setChats: Dispatch<SetStateAction<ChatResponseDto[]>>;
	setMessages: Dispatch<SetStateAction<MessageDto[]>>;
	activeChatIdRef: RefObject<string | null>;
}

/** Uploads documents to the chat managed by `useAiChats`, creating one first if none is selected. Throws what failed. */
export default function useAiDocumentUpload({
	selectedChatId,
	setSelectedChatId,
	setChats,
	setMessages,
	activeChatIdRef,
}: UseAiDocumentUploadParams) {
	const [isUploading, setIsUploading] = useState(false);
	const [pendingDocumentFileName, setPendingDocumentFileName] = useState<
		string | null
	>(null);
	// Which chat the in-flight upload belongs to, so its pending message is
	// only shown while that chat is the one open.
	const [uploadChatId, setUploadChatId] = useState<string | null>(null);

	// Kept here too, as the backend only knows of a stop once it has the file.
	const isStopRequested = useRef(false);
	const stopUpload = useCallback(() => {
		isStopRequested.current = true;
	}, []);

	const uploadDocumentsToChat = useCallback(
		async (files: File[]) => {
			isStopRequested.current = false;
			setIsUploading(true);
			setPendingDocumentFileName(files[0].name);
			setUploadChatId(selectedChatId);

			try {
				let chatId = selectedChatId;
				// A chat made just for these files is dropped rather than left empty.
				let isLeftEmpty = false;
				if (!chatId) {
					const chat = await createAiChat(files[0].name);
					chatId = chat.id;
					isLeftEmpty = true;
					activeChatIdRef.current = chat.id;
					setSelectedChatId(chat.id);
					setUploadChatId(chat.id);
					setChats(prev => [toChatResponseDto(chat), ...prev]);
				}

				// One that fails doesn't stop the rest; the errors are thrown last.
				const errors: unknown[] = [];
				for (const file of files) {
					setPendingDocumentFileName(file.name);
					try {
						const bytesBase64 = await blobToBase64(file);
						if (isStopRequested.current) break;
						const outcome = await uploadDocument({
							chatId,
							fileName: file.name,
							bytesBase64,
						});
						if (outcome === "stopped") break;
						const isFirst = isLeftEmpty;
						isLeftEmpty = false;
						if (isFirst && file !== files[0]) {
							// The file it was named after failed.
							const id = chatId;
							await renameAiChat(id, file.name);
							setChats(prev =>
								prev.map(chat =>
									chat.id === id
										? { ...chat, title: file.name }
										: chat,
								),
							);
						}
						const msgs = await getChatMessagesOrdered(chatId);
						// Only if the user is still on this chat, or it would overwrite
						// the chat now shown.
						if (chatId === activeChatIdRef.current)
							setMessages(msgs);
					} catch (error) {
						errors.push(error);
					}
				}

				if (isLeftEmpty) {
					const id = chatId;
					try {
						await deleteAiChat(id);
						setChats(prev => prev.filter(c => c.id !== id));
						if (id === activeChatIdRef.current) {
							activeChatIdRef.current = null;
							setSelectedChatId(null);
						}
					} catch (error) {
						errors.push(error);
					}
				}
				throwErrors(errors);
			} finally {
				setIsUploading(false);
				setPendingDocumentFileName(null);
				setUploadChatId(null);
			}
		},
		[
			activeChatIdRef,
			selectedChatId,
			setChats,
			setMessages,
			setSelectedChatId,
		],
	);

	// Same idea as streaming's pending text: only surface it while the chat
	// it belongs to is the one open.
	const isViewingUploadChat = uploadChatId === selectedChatId;

	return {
		isUploading,
		pendingDocumentFileName: isViewingUploadChat
			? pendingDocumentFileName
			: null,
		uploadDocumentsToChat,
		stopUpload,
	};
}
