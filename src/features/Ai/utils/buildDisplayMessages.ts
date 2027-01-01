import MessageDto, {
	ApprovalStatus,
	MessageContentDto,
} from "../../../api/aiIntegration/dto/messageDto";
import { ElementId } from "../../../types/elements/elementId";
import { linkRejectedCalls, RejectedCall } from "./linkRejectedCalls";

/** A call is `interrupted` when it was saved without a result, as when the app closed while it ran. */
export type ToolCallState = "running" | "done" | "interrupted";

export interface DisplayMessage {
	id: string;
	content: MessageContentDto;
	/** How far a `toolCall` got, as its result isn't shown by itself. */
	callState?: ToolCallState;
	/** Whether this is the assistant reply currently being streamed in. */
	isStreaming?: boolean;
	/** Text snippets the user selected as additional context, for `human` messages. */
	contextSnippets?: string[];
	/** The asset ids of the pictures a `human` message was sent with. */
	pictures?: string[];
	/** Where a `toolCall`'s change lands, e.g. the parent a card goes in. */
	toolLocation?: ElementId;
	/** Set on calls awaiting approval; `messageId` is the persisted message to resolve. */
	approval?: {
		messageId: string;
		status: ApprovalStatus;
		markdown: string;
		resultMarkdown?: string;
		/** What the user asked to change when they rejected it. */
		rejectionReason?: string;
		rejectedAt?: string;
	};
	/** The call a `human` message asks to change, when it was sent by rejecting one. */
	rejectedCall?: RejectedCall;
}

/** An approval the user resolved since the messages were loaded. */
export interface ResolvedApproval {
	status: ApprovalStatus;
	/** What the call did in the end, as the user may have edited it. */
	markdown?: string;
	resultMarkdown?: string;
	rejectionReason?: string;
	rejectedAt?: string;
}

/** A tool call or its result in the reply being streamed, or text the AI wrote before a call. */
export interface StreamingToolMessage {
	id: string;
	content: MessageContentDto;
	/** The persisted message id of a streaming `toolCall`. */
	messageId?: string;
	/** Where a streaming `toolCall`'s change lands. */
	toolLocation?: ElementId;
	/** What a streaming `toolCall` awaiting approval asks the user. */
	approvalMarkdown?: string;
}

/** A saved or streaming message, with what only saved ones have. */
interface SourceMessage extends StreamingToolMessage {
	approvalResultMarkdown?: string;
	contextSnippets?: string[];
	pictures?: string[];
}

/**
 * A chat's saved messages plus the prompt and streaming reply that exist only in memory until
 * `DefaultAiStreamer::stream` saves them, so the list stays consistent while a reply streams.
 */
export function buildDisplayMessages(
	persisted: MessageDto[],
	pendingHumanText: string | null,
	streamingAssistantText: string | null,
	pendingDocumentFileName: string | null = null,
	pendingContextSnippets: string[] | null = null,
	streamingToolMessages: StreamingToolMessage[] = [],
	/** Approvals resolved since the messages were loaded, keyed by message id. */
	resolvedApprovals: Record<string, ResolvedApproval> = {},
	pendingPictures: string[] | null = null,
): DisplayMessage[] {
	const doneCalls = new Set<string>();
	for (const { content } of [...persisted, ...streamingToolMessages]) {
		if (content.type === "toolResult") doneCalls.add(content.value.id);
	}
	const streamedCalls = new Set<string>();
	for (const { content } of streamingToolMessages) {
		if (content.type === "toolCall") streamedCalls.add(content.value.id);
	}
	const callState = (callId: string): ToolCallState => {
		if (doneCalls.has(callId)) return "done";
		return streamedCalls.has(callId) ? "running" : "interrupted";
	};

	const toDisplayMessage = ({
		id,
		messageId,
		content,
		toolLocation,
		approvalMarkdown,
		approvalResultMarkdown,
		contextSnippets,
		pictures,
	}: SourceMessage): DisplayMessage[] => {
		// The call's own line, which stays in place, says it's done.
		if (content.type === "toolResult") return [];
		if (content.type !== "toolCall")
			return [{ id, content, contextSnippets, pictures }];

		const message = {
			id,
			content,
			toolLocation,
			callState: callState(content.value.id),
		};
		if (!content.value.approval || messageId === undefined)
			return [message];
		const resolved = resolvedApprovals[messageId] as
			ResolvedApproval | undefined;
		const { status, rejectionReason, rejectedAt } =
			resolved ?? content.value.approval;
		return [
			{
				...message,
				approval: {
					messageId,
					status,
					rejectionReason,
					rejectedAt,
					markdown: resolved?.markdown ?? approvalMarkdown ?? "",
					resultMarkdown: resolved
						? resolved.resultMarkdown
						: approvalResultMarkdown,
				},
			},
		];
	};

	const items = persisted.flatMap(message =>
		toDisplayMessage({
			...message,
			messageId: message.id,
			contextSnippets: nonEmpty(message.contextSnippets),
			pictures: nonEmpty(message.pictures),
		}),
	);

	if (pendingDocumentFileName !== null) {
		items.push({
			id: "pending-document",
			content: {
				type: "document",
				value: { fileName: pendingDocumentFileName },
			},
			isStreaming: true,
		});
	}

	if (pendingHumanText !== null) {
		items.push({
			id: "pending-human",
			content: { type: "human", value: pendingHumanText },
			contextSnippets: nonEmpty(pendingContextSnippets),
			pictures: nonEmpty(pendingPictures),
		});
	}

	items.push(...streamingToolMessages.flatMap(toDisplayMessage));

	if (streamingAssistantText !== null) {
		items.push({
			id: "pending-assistant",
			content: { type: "assistant", value: streamingAssistantText },
			isStreaming: true,
		});
	}

	const sentAt = new Map(
		persisted.map(message => [message.id, message.createdDate]),
	);
	return linkRejectedCalls(items, id => sentAt.get(id));
}

function nonEmpty(items: string[] | null) {
	return items && items.length > 0 ? items : undefined;
}
