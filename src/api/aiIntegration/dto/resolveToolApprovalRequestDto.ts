export type ApprovalDecisionDto =
	/** `arguments` holds the call's arguments as the user edited them. */
	| { type: "approve"; arguments?: unknown }
	/** `reason` is what the user wants changed, told to the model. */
	| { type: "reject"; reason?: string }
	/** Has a rejected call await approval again. */
	| { type: "undoRejection" };

export default interface ResolveToolApprovalRequestDto {
	messageId: string;
	decision: ApprovalDecisionDto;
}
