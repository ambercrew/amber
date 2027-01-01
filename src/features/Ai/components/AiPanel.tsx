import { useCallback, useEffect, useState } from "react";
import {
	ActionIcon,
	Alert,
	Button,
	Group,
	Menu,
	Stack,
	Text,
} from "@mantine/core";
import {
	AiPromptLibraryIcon,
	BugReportIcon,
	CautionIcon,
	DeleteIcon,
	EditIcon,
	InformationIcon,
	MoreActionsIcon,
} from "../../../config/icons";
import { openUrl } from "@tauri-apps/plugin-opener";
import useAiChats from "../hooks/useAiChats";
import useAiStreaming from "../hooks/useAiStreaming";
import useAiDocumentUpload from "../hooks/useAiDocumentUpload";
import useFileDrop from "../hooks/useFileDrop";
import {
	buildDisplayMessages,
	ResolvedApproval,
} from "../utils/buildDisplayMessages";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import {
	selectAiContextPictures,
	selectAiContextSnippets,
	selectIsAttachingAiPicture,
	selectPendingAiPrompt,
	selectPendingAiPromptElementId,
} from "../../../stores/aiContext/aiContextSelectors";
import { clearPendingAiPrompt } from "../../../stores/aiContext/aiContextReducer";
import {
	openAiPromptLibraryModal,
	openSettingsModal,
} from "../../../stores/app/appReducer";
import { selectSettings } from "../../../stores/settings/settingsSelectors";
import { aiReportUrl } from "../utils/aiReportUrl";
import { isAiSetUp } from "../utils/isAiSetUp";
import { attachAiPicturesAction } from "../../../stores/aiContext/aiContextActions";
import { blobToDataUri } from "../../../utils/blobToDataUri";
import { readClipboardImage } from "../../../utils/pastedImages";
import { throwErrors } from "../../../utils/throwErrors";
import { isAttachableDocument } from "../utils/attachableTypes";
import useAppDispatch from "../../../hooks/useAppDispatch";
import ChatMessages from "./ChatMessages";
import ChatInput from "./ChatInput";
import ChatSelectMenu from "./ChatSelectMenu";
import RenameChatModal from "./RenameChatModal";
import DeleteChatModal from "./DeleteChatModal";
import AiContextItems from "./AiContextItems";
import AiCapabilitiesModal from "./AiCapabilitiesModal";

function AiPanel() {
	const currentElementId =
		useAppSelector(selectCurrentElement)?.data.meta.elementId ?? null;
	const contextSnippets = useAppSelector(selectAiContextSnippets).map(
		snippet => snippet.text,
	);
	const hasPictures = useAppSelector(selectAiContextPictures).length > 0;
	const isAttachingPicture = useAppSelector(selectIsAttachingAiPicture);
	const pendingPrompt = useAppSelector(selectPendingAiPrompt);
	const pendingPromptElementId = useAppSelector(
		selectPendingAiPromptElementId,
	);
	const settings = useAppSelector(selectSettings);
	const needsSetup = !!settings && !isAiSetUp(settings);
	const dispatch = useAppDispatch();

	const {
		chats,
		setChats,
		selectedChatId,
		setSelectedChatId,
		messages,
		setMessages,
		activeChatIdRef,
		callApi,
		errorMessage,
		clearErrorMessage,
		refreshChats,
		openChat,
		startNewChat,
		removeChat,
		renameChat,
		branchChat,
	} = useAiChats();

	const {
		pendingHumanText,
		pendingContextSnippets,
		pendingPictures,
		streamingAssistantText,
		streamingToolMessages,
		isStreaming,
		streamError,
		clearStreamError,
		picturesNotice,
		clearPicturesNotice,
		failedPrompt,
		failedElementId,
		restoreKey,
		sendPrompt,
		stopGeneration,
	} = useAiStreaming({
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
	});

	const {
		isUploading,
		pendingDocumentFileName,
		uploadDocumentsToChat,
		stopUpload,
	} = useAiDocumentUpload({
		selectedChatId,
		setSelectedChatId,
		setChats,
		setMessages,
		activeChatIdRef,
	});

	const attachFiles = (files: File[]) => {
		const pictures = files.filter(({ type }) => type.startsWith("image/"));
		const others = files.filter(file => !pictures.includes(file));
		const documents = others.filter(isAttachableDocument);
		const errors: unknown[] = [];
		if (documents.length < others.length)
			errors.push(
				"Only pictures, PDFs, text and Markdown files can be added.",
			);

		const attaching: Promise<void>[] = [];
		if (pictures.length > 0)
			attaching.push(
				dispatch(
					attachAiPicturesAction(
						pictures.map(file => () => blobToDataUri(file)),
					),
				),
			);
		if (documents.length > 0 && (isStreaming || isUploading))
			errors.push(
				isStreaming
					? "Documents can be added once the reply is finished."
					: "More documents can be added once this upload is finished.",
			);
		else if (documents.length > 0)
			attaching.push(uploadDocumentsToChat(documents));

		clearErrorMessage();
		void callApi(async () => {
			for (const result of await Promise.allSettled(attaching))
				if (result.status === "rejected") errors.push(result.reason);
			throwErrors(errors);
		});
	};
	const pasteFromClipboard = () => {
		clearErrorMessage();
		void callApi(() =>
			dispatch(attachAiPicturesAction([readClipboardImage])),
		);
	};
	const { isDraggingFiles, dropProps } = useFileDrop(attachFiles);

	const [isRenaming, setIsRenaming] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [isCapabilitiesOpen, setIsCapabilitiesOpen] = useState(false);
	// Resolved since the messages were loaded, keyed by message id.
	const [resolvedApprovals, setResolvedApprovals] = useState<
		Record<string, ResolvedApproval>
	>({});
	const onToolApprovalResolved = useCallback(
		(messageId: string, resolved: ResolvedApproval) =>
			setResolvedApprovals(prev => ({ ...prev, [messageId]: resolved })),
		[],
	);

	const selectedChat = chats.find(chat => chat.id === selectedChatId);

	// Waits for any running reply, so a prompt asked mid-stream isn't dropped, and for pictures still being attached.
	useEffect(() => {
		if (!pendingPrompt || isStreaming || isAttachingPicture) return;
		dispatch(clearPendingAiPrompt());
		void sendPrompt(pendingPrompt, pendingPromptElementId ?? undefined);
	}, [
		pendingPrompt,
		pendingPromptElementId,
		isStreaming,
		isAttachingPicture,
		sendPrompt,
		dispatch,
	]);

	useEffect(() => {
		void refreshChats();
		// Only re-fetch on mount, not on every render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const displayMessages = buildDisplayMessages(
		messages,
		pendingHumanText,
		streamingAssistantText,
		pendingDocumentFileName,
		pendingContextSnippets,
		streamingToolMessages,
		resolvedApprovals,
		pendingPictures,
	);

	return (
		<Stack
			gap={0}
			h="100%"
			style={{
				flex: 1,
				minHeight: 0,
				// Shows where files can be dropped, without moving anything.
				outline: isDraggingFiles
					? "2px dashed var(--mantine-primary-color-filled)"
					: undefined,
				outlineOffset: 4,
			}}
			{...dropProps}>
			<Group justify="space-between" pb="xs" gap="xs" wrap="nowrap">
				<ChatSelectMenu
					chats={chats}
					selectedChatId={selectedChatId}
					onSelect={id => void openChat(id)}
					onNewChat={startNewChat}
				/>
				<Menu position="bottom-end" width={200}>
					<Menu.Target>
						<ActionIcon
							variant="subtle"
							color="gray"
							c="dimmed"
							size="lg"
							aria-label="Chat actions">
							<MoreActionsIcon size={18} weight="bold" />
						</ActionIcon>
					</Menu.Target>

					<Menu.Dropdown>
						<Menu.Item
							leftSection={<EditIcon size={14} />}
							disabled={!selectedChat}
							onClick={() => setIsRenaming(true)}>
							Rename chat
						</Menu.Item>
						<Menu.Item
							color="red"
							leftSection={<DeleteIcon size={14} />}
							disabled={!selectedChat}
							onClick={() => setIsDeleting(true)}>
							Delete chat
						</Menu.Item>
						<Menu.Divider />
						<Menu.Item
							leftSection={<AiPromptLibraryIcon size={14} />}
							onClick={() =>
								dispatch(openAiPromptLibraryModal())
							}>
							Prompt library
						</Menu.Item>
						<Menu.Item
							leftSection={<InformationIcon size={14} />}
							onClick={() => setIsCapabilitiesOpen(true)}>
							What the AI can do
						</Menu.Item>
						<Menu.Item
							leftSection={<BugReportIcon size={14} />}
							disabled={!settings}
							onClick={() =>
								settings && void openUrl(aiReportUrl(settings))
							}>
							Report an AI answer
						</Menu.Item>
					</Menu.Dropdown>
				</Menu>
			</Group>

			{(errorMessage ?? streamError) && (
				<Alert
					color="red"
					icon={<CautionIcon size={16} />}
					mb="xs"
					withCloseButton
					// Long unbroken errors (URLs, JSON) must wrap or they push the close button off-screen.
					styles={{
						body: { minWidth: 0 },
						message: { overflowWrap: "anywhere" },
					}}
					onClose={() => {
						clearErrorMessage();
						clearStreamError();
					}}
					title="Something went wrong">
					<Text size="sm" style={{ whiteSpace: "pre-line" }}>
						{errorMessage ?? streamError}
					</Text>
					{needsSetup && (
						<Button
							variant="default"
							size="xs"
							mt="xs"
							onClick={() => dispatch(openSettingsModal("ai"))}>
							Open AI settings
						</Button>
					)}
				</Alert>
			)}

			{picturesNotice && (
				<Alert
					color="yellow"
					icon={<CautionIcon size={16} />}
					mb="xs"
					withCloseButton
					onClose={clearPicturesNotice}>
					<Text size="sm">{picturesNotice}</Text>
				</Alert>
			)}

			<ChatMessages
				// The one shown, as the selected one's messages may still be loading.
				chatId={messages[0]?.chatId ?? selectedChatId}
				messages={displayMessages}
				onToolApprovalResolved={onToolApprovalResolved}
				onAskForChanges={(reason, elementId) =>
					void sendPrompt(reason, elementId, false)
				}
				isBusy={isStreaming || isUploading}
				isAskDisabled={isStreaming || isUploading || isAttachingPicture}
				onAsk={prompt => void sendPrompt(prompt)}
				// Messages being streamed or uploaded aren't saved yet, so there's nothing to branch from.
				onBranchMessage={
					selectedChatId && !isStreaming && !isUploading
						? messageId =>
								void branchChat(selectedChatId, messageId)
						: undefined
				}
			/>
			<AiContextItems />
			<ChatInput
				isStreaming={isStreaming}
				isUploading={isUploading}
				onSend={(prompt, isRestored) =>
					void sendPrompt(
						prompt,
						isRestored ? failedElementId : undefined,
					)
				}
				onStop={() => {
					stopUpload();
					void stopGeneration();
				}}
				hasPictures={hasPictures}
				isAttaching={isAttachingPicture}
				onAttachFiles={attachFiles}
				onPasteFromClipboard={pasteFromClipboard}
				onManagePrompts={() => dispatch(openAiPromptLibraryModal())}
				failedPrompt={failedPrompt ?? undefined}
				restoreKey={restoreKey}
			/>

			<AiCapabilitiesModal
				opened={isCapabilitiesOpen}
				onClose={() => setIsCapabilitiesOpen(false)}
			/>

			{selectedChat && (
				<RenameChatModal
					key={selectedChat.id}
					opened={isRenaming}
					initialTitle={selectedChat.title}
					onClose={() => setIsRenaming(false)}
					onConfirm={title => void renameChat(selectedChat.id, title)}
				/>
			)}

			<DeleteChatModal
				opened={isDeleting}
				onClose={() => setIsDeleting(false)}
				onConfirm={() => {
					if (selectedChatId) void removeChat(selectedChatId);
				}}
			/>
		</Stack>
	);
}

export default AiPanel;
