import MessageDto from "../../../api/aiIntegration/dto/messageDto";
import { ResolvedApproval } from "./buildDisplayMessages";

/** What the chat shows from now on for a call just approved or rejected. */
export function toResolvedApproval(
	message: MessageDto,
): ResolvedApproval | undefined {
	if (message.content.type !== "toolCall") return undefined;
	const status = message.content.value.approval?.status;
	return (
		status && {
			status,
			markdown: message.approvalMarkdown,
			resultMarkdown: message.approvalResultMarkdown,
		}
	);
}
