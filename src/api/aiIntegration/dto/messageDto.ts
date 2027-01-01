import { ElementId } from "../../../types/elements/elementId";

export type MessageContentDto =
	| { type: "human"; value: string }
	| { type: "document"; value: DocumentContentDto }
	| { type: "assistant"; value: string }
	| { type: "toolCall"; value: ToolCallContentDto }
	| { type: "toolResult"; value: ToolResultContentDto };

export interface DocumentContentDto {
	fileName: string;
}

export interface ToolCallContentDto {
	id: string;
	name: string;
	arguments: unknown;
	approval?: ToolApprovalDto;
	/** Whether its arguments were wrong, so it never ran and the user wasn't asked. */
	invalid?: boolean;
}

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ToolApprovalDto {
	/** What the tool needs besides its arguments to run later; opaque to the frontend. */
	context: unknown;
	status: ApprovalStatus;
	output?: string;
	/** What the user wants changed, if they said so when rejecting it. */
	rejectionReason?: string;
	rejectedAt?: string;
}

export interface ToolResultContentDto {
	id: string;
	/** Empty in a saved chat's messages, as it's never shown. */
	text: string;
}

export default interface MessageDto {
	id: string;
	createdDate: string;
	chatId: string;
	content: MessageContentDto;
	contextSnippets: string[];
	/** The asset ids of the pictures it was sent with. */
	pictures: string[];
	toolLocation?: ElementId;
	approvalMarkdown?: string;
	approvalResultMarkdown?: string;
	/** What was open when a call awaiting approval was made. */
	approvalOpenElement?: ElementId;
}
