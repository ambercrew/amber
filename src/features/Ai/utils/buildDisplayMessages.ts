import MessageDto, {
	ApprovalStatus,
	MessageContentDto,
	ToolCallContentDto,
} from "../../../api/aiIntegration/dto/messageDto";
import { ElementId } from "../../../types/elements/elementId";
import { linkRejectedCalls, RejectedCall } from "./linkRejectedCalls";

export interface DisplayMessage {
	id: string;
	content: MessageContentDto;
	/** Name of the tool a `toolCall`/`toolResult` message belongs to, resolved by matching ids. */
	toolName?: string;
	/** Whether this is the assistant reply currently being streamed in. */
	isStreaming?: boolean;
	/** Text snippets the user selected as additional context, for `human` messages. */
	contextSnippets?: string[];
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
): DisplayMessage[] {
	// `toolResult` messages don't carry the tool's name, only the id of the
	// `toolCall` they answer, so it has to be looked up from that call.
	const callsById = new Map<string, ToolCallContentDto>();
	for (const { content } of [...persisted, ...streamingToolMessages]) {
		if (content.type === "toolCall")
			callsById.set(content.value.id, content.value);
	}

	const toDisplayMessage = ({
		id,
		messageId,
		content,
		toolLocation,
		approvalMarkdown,
		approvalResultMarkdown,
		contextSnippets,
	}: SourceMessage): DisplayMessage[] => {
		if (content.type !== "toolCall" && content.type !== "toolResult")
			return [{ id, content, contextSnippets }];

		const call = callsById.get(content.value.id);
		// The approval card, or the note that the call was invalid, already says what became of it.
		if (content.type === "toolResult" && (call?.approval ?? call?.invalid))
			return [];

		const message = { id, content, toolName: call?.name, toolLocation };
		if (
			content.type !== "toolCall" ||
			!content.value.approval ||
			messageId === undefined
		)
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

function nonEmpty(snippets: string[] | null) {
	return snippets && snippets.length > 0 ? snippets : undefined;
}
