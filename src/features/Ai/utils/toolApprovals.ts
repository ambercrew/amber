import MessageDto from "../../../api/aiIntegration/dto/messageDto";
import { ResolvedApproval } from "./buildDisplayMessages";

/** What the chat shows from now on for a call just approved or rejected. */
export function toResolvedApproval(
	message: MessageDto,
): ResolvedApproval | undefined {
	if (message.content.type !== "toolCall") return undefined;
	const approval = message.content.value.approval;
	return (
		approval && {
			status: approval.status,
			rejectionReason: approval.rejectionReason,
			rejectedAt: approval.rejectedAt,
			markdown: message.approvalMarkdown,
			resultMarkdown: message.approvalResultMarkdown,
		}
	);
}
