import { DisplayMessage } from "../utils/buildDisplayMessages";
import ChatMessageList from "./ChatMessageList";
import EmptyChat from "./EmptyChat";
import { OnAskForChanges, OnToolApprovalResolved } from "./ToolApprovalCard";

interface ChatMessagesProps {
	/** The chat `messages` belong to; another one opens at its end. */
	chatId: string | null;
	messages: DisplayMessage[];
	onToolApprovalResolved?: OnToolApprovalResolved;
	onAskForChanges?: OnAskForChanges;
	/** Whether the AI is still replying, and may make more calls. */
	isBusy?: boolean;
	/** Branches the chat at a message into a new chat; omitted while messages aren't all saved yet. */
	onBranchMessage?: (messageId: string) => void;
	/** Sends one of the prompts an empty chat offers. */
	onAsk: (prompt: string) => void;
}

function ChatMessages({
	chatId,
	messages,
	onAsk,
	...listProps
}: ChatMessagesProps) {
	if (messages.length === 0) {
		return <EmptyChat disabled={listProps.isBusy} onAsk={onAsk} />;
	}

	return <ChatMessageList key={chatId} messages={messages} {...listProps} />;
}

export default ChatMessages;
