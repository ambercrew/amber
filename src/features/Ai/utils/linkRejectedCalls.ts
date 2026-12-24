import { parseApprovalParts } from "../../../api/aiIntegration/dto/approvalField";
import { DisplayMessage } from "./buildDisplayMessages";

/** A call the user rejected saying what to change, as shown on the message they said it in. */
export interface RejectedCall {
	messageId: string;
	toolName?: string;
	/** The first thing the call would have written, such as a card's front. */
	text?: string;
}

/**
 * Tells each message sent by rejecting a call which one it was: the last one rejected by then with its text as
 * the reason, as several can be rejected in the same words. `sentAt` gives when a message was sent.
 */
export function linkRejectedCalls(
	messages: DisplayMessage[],
	sentAt: (messageId: string) => string | undefined,
): DisplayMessage[] {
	const rejected: DisplayMessage[] = [];
	return messages.map(message => {
		if (message.approval?.rejectionReason) rejected.push(message);
		if (message.content.type !== "human") return message;

		const reason = message.content.value.trim();
		const sent = secondOf(sentAt(message.id)) ?? Infinity;
		const [call] = rejected
			.filter(
				({ approval }) =>
					approval?.rejectionReason === reason &&
					(secondOf(approval.rejectedAt) ?? 0) <= sent,
			)
			.sort(
				(a, b) =>
					timeOf(b.approval?.rejectedAt) -
					timeOf(a.approval?.rejectedAt),
			);
		if (!call) return message;
		rejected.splice(rejected.indexOf(call), 1);
		return { ...message, rejectedCall: describe(call) };
	});
}

function describe({ content, approval }: DisplayMessage): RejectedCall {
	const call = content.type === "toolCall" ? content.value : undefined;
	const field = parseApprovalParts(approval?.markdown ?? "").find(
		part => part.name,
	);
	const written = (call?.arguments ?? {}) as Record<string, unknown>;
	const text = field?.name && written[field.name];
	return {
		messageId: approval?.messageId ?? "",
		toolName: call?.name,
		text: typeof text === "string" ? text : undefined,
	};
}

function timeOf(date: string | undefined) {
	return date ? Date.parse(date) || 0 : 0;
}

/** Messages' dates are stored to the second, so times are compared by it. */
function secondOf(date: string | undefined) {
	const time = timeOf(date);
	return time ? Math.floor(time / 1000) : undefined;
}
