import { useEffect, useRef } from "react";
import { Box, Center, ScrollArea, Stack, Text } from "@mantine/core";
import { useStickToBottom } from "use-stick-to-bottom";
import { DisplayMessage } from "../utils/buildDisplayMessages";
import MessageBubble from "./MessageBubble";
import { OnAskForChanges, OnToolApprovalResolved } from "./ToolApprovalCard";

interface ChatMessagesProps {
	chatId: string | null;
	messages: DisplayMessage[];
	onToolApprovalResolved?: OnToolApprovalResolved;
	onAskForChanges?: OnAskForChanges;
	/** Whether the AI is still replying, and may make more calls. */
	isBusy?: boolean;
	/** Branches the chat at a message into a new chat; omitted while messages aren't all saved yet. */
	onBranchMessage?: (messageId: string) => void;
}

function ChatMessages({
	chatId,
	messages,
	onToolApprovalResolved,
	onAskForChanges,
	isBusy = false,
	onBranchMessage,
}: ChatMessagesProps) {
	const { scrollRef, contentRef, scrollToBottom, stopScroll } =
		useStickToBottom({
			initial: "instant",
			resize: "instant",
		});
	const callsRef = useRef(new Map<string, HTMLElement>());
	const showCall = (messageId: string) => {
		// Or a reply being written would pull the chat back down.
		stopScroll();
		callsRef.current.get(messageId)?.scrollIntoView({ block: "center" });
	};

	// Switching chats always jumps to the bottom, even if the previous chat
	// had been scrolled up and left un-pinned.
	useEffect(() => {
		void scrollToBottom({ animation: "instant" });
	}, [chatId, scrollToBottom]);

	if (messages.length === 0) {
		return (
			<Center style={{ flex: 1, minHeight: 0 }} px="md">
				<Text size="sm" c="dimmed" ta="center">
					Ask a question to start a conversation.
				</Text>
			</Center>
		);
	}

	return (
		<ScrollArea
			viewportRef={scrollRef}
			offsetScrollbars
			style={{ flex: 1 }}>
			<Stack ref={contentRef} gap="sm">
				{messages.map(message => {
					const callId = message.approval?.messageId;
					return (
						<Box
							key={message.id}
							ref={(node: HTMLDivElement | null) => {
								if (!callId || !node) return;
								const calls = callsRef.current;
								calls.set(callId, node);
								return () => void calls.delete(callId);
							}}>
							<MessageBubble
								id={message.id}
								content={message.content}
								toolName={message.toolName}
								isStreaming={message.isStreaming}
								contextSnippets={message.contextSnippets}
								toolLocation={message.toolLocation}
								approval={message.approval}
								rejectedCall={message.rejectedCall}
								onShowCall={showCall}
								onToolApprovalResolved={onToolApprovalResolved}
								onAskForChanges={onAskForChanges}
								isBusy={isBusy}
								onBranch={
									onBranchMessage &&
									(() => onBranchMessage(message.id))
								}
							/>
						</Box>
					);
				})}
			</Stack>
		</ScrollArea>
	);
}

export default ChatMessages;
