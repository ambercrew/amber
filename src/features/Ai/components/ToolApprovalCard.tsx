import { ReactNode, useMemo, useState } from "react";
import {
	ActionIcon,
	Box,
	Button,
	Card,
	Group,
	Stack,
	Text,
} from "@mantine/core";
import {
	ApprovalPendingIcon,
	ApproveIcon,
	ApprovedIcon,
	AskForChangesIcon,
	EditIcon,
	RejectIcon,
	RejectedIcon,
} from "../../../config/icons";
import {
	ApprovalStatus,
	ToolCallContentDto,
} from "../../../api/aiIntegration/dto/messageDto";
import { resolveToolApproval } from "../../../api/aiIntegration/api/aiApi";
import { ApprovalDecisionDto } from "../../../api/aiIntegration/dto/resolveToolApprovalRequestDto";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import useApi from "../../../hooks/useApi";
import { ResolvedApproval } from "../utils/buildDisplayMessages";
import { toResolvedApproval } from "../utils/toolApprovals";
import { parseApprovalParts } from "../../../api/aiIntegration/dto/approvalField";
import { readableToolName } from "../utils/readableToolName";
import AiMarkdown from "./AiMarkdown";
import SubmitTextarea from "./SubmitTextarea";
import ElementNodeIcon from "../../../components/ElementNodeIcon/ElementNodeIcon";
import {
	ELEMENT_REFERENCE_TAG,
	parseElementReference,
} from "../../../api/aiIntegration/dto/elementReference";
import ToolCallLocation from "./ToolCallLocation";
import { ElementId } from "../../../types/elements/elementId";

export type OnToolApprovalResolved = (
	messageId: string,
	resolved: ResolvedApproval,
) => void;

/** Sends the AI what to change about a call the user rejected, with the element it was made on. */
export type OnAskForChanges = (
	reason: string,
	elementId: ElementId | null,
) => void;

/** What the user is writing on the card: an edit of the call, or what the AI should change. */
type Draft =
	| { type: "edit"; values: Record<string, string> }
	| { type: "changes"; reason: string };

interface ToolApprovalCardProps {
	messageId: string;
	toolCall: ToolCallContentDto;
	status: ApprovalStatus;
	/** Where the call's change lands, e.g. the parent a card goes in. */
	location?: ElementId;
	/** What the user is asked to approve, written by the tool; may hold `<element-ref>` tags. */
	markdown: string;
	/** Added by the tool once an approved call ran, e.g. linking what it created. */
	resultMarkdown?: string;
	/** What the user asked to change when they rejected it. */
	rejectionReason?: string;
	onResolved?: OnToolApprovalResolved;
	onAskForChanges?: OnAskForChanges;
	/** Whether the AI is still replying, so nothing can be sent to it, and its cards may still remount. */
	isBusy?: boolean;
}

const STATUS_ICONS: Record<ApprovalStatus, ReactNode> = {
	pending: <ApprovalPendingIcon size={18} />,
	approved: (
		<ApprovedIcon size={18} color="var(--mantine-primary-color-filled)" />
	),
	rejected: <RejectedIcon size={18} color="var(--mantine-color-dimmed)" />,
};

interface DecisionButtonProps {
	status: ApprovalStatus;
	decision: Exclude<ApprovalStatus, "pending">;
	disabled: boolean;
	onClick: () => void;
}

const DECISIONS = {
	approved: {
		label: "Approve",
		chosenLabel: "Approved",
		icon: <ApproveIcon size={14} />,
		pendingVariant: "filled",
		chosenVariant: "filled",
		color: undefined,
		ring: "var(--mantine-primary-color-light)",
	},
	rejected: {
		label: "Reject",
		chosenLabel: "Rejected",
		icon: <RejectIcon size={14} />,
		pendingVariant: "default",
		chosenVariant: "light",
		color: "red",
		ring: undefined,
	},
} as const;

/** While pending, a choice; once resolved, the chosen one stays filled and the other recedes. */
function DecisionButton({
	status,
	decision,
	disabled,
	onClick,
}: DecisionButtonProps) {
	const {
		label,
		chosenLabel,
		icon,
		pendingVariant,
		chosenVariant,
		color,
		ring,
	} = DECISIONS[decision];

	if (status === "pending") {
		return (
			<Button
				variant={pendingVariant}
				size="xs"
				leftSection={icon}
				disabled={disabled}
				onClick={onClick}>
				{label}
			</Button>
		);
	}

	const chosen = status === decision;
	// A `div`, since a resolved decision can't be clicked again.
	return (
		<Button
			component="div"
			variant={chosen ? chosenVariant : "subtle"}
			color={chosen ? color : "gray"}
			c={chosen ? undefined : "dimmed"}
			size="xs"
			leftSection={icon}
			style={{
				pointerEvents: "none",
				boxShadow: chosen && ring ? `0 0 0 2px ${ring}` : undefined,
			}}>
			{chosen ? chosenLabel : label}
		</Button>
	);
}

/** Starts writing on the card; its label is only a tooltip, so it opens on touch too. */
function DraftAction({
	label,
	icon,
	disabled,
	onClick,
}: {
	label: string;
	icon: ReactNode;
	disabled: boolean;
	onClick: () => void;
}) {
	return (
		<AppTooltip label={label} touch>
			<ActionIcon
				variant="subtle"
				color="gray"
				disabled={disabled}
				onClick={onClick}
				aria-label={label}>
				{icon}
			</ActionIcon>
		</AppTooltip>
	);
}

function firstElementReference(markdown: string) {
	const node = new DOMParser()
		.parseFromString(markdown, "text/html")
		.querySelector(ELEMENT_REFERENCE_TAG);
	return node && parseElementReference(node);
}

/** What an approved call did, e.g. linking the card it created, above the decision buttons. */
function ToolCallResult({ markdown }: { markdown: string }) {
	const element = useMemo(() => firstElementReference(markdown), [markdown]);
	return (
		<Group gap={4} wrap="nowrap" miw={0} c="dimmed">
			<Box display="flex" style={{ flexShrink: 0 }}>
				{element ? (
					<ElementNodeIcon type={element.type} size={14} />
				) : (
					<ApproveIcon size={14} />
				)}
			</Box>
			<Box fz="xs" miw={0}>
				<AiMarkdown markdown={markdown} />
			</Box>
		</Group>
	);
}

function ToolApprovalCard({
	messageId,
	toolCall,
	status,
	location,
	markdown,
	resultMarkdown,
	rejectionReason,
	onResolved,
	onAskForChanges,
	isBusy = false,
}: ToolApprovalCardProps) {
	const { callApi, isSendingRequest, errorMessage, clearErrorMessage } =
		useApi();
	const [draft, setDraft] = useState<Draft | null>(null);
	const toolName = readableToolName(toolCall.name);
	const parts = parseApprovalParts(markdown);
	const callArguments = toolCall.arguments as Record<string, string>;

	const resolve = (decision: ApprovalDecisionDto) => {
		clearErrorMessage();
		return callApi(async () => {
			const message = await resolveToolApproval({ messageId, decision });
			setDraft(null);
			const resolved = toResolvedApproval(message);
			if (resolved) onResolved?.(messageId, resolved);
			if (decision.type === "reject" && decision.reason) {
				onAskForChanges?.(
					decision.reason,
					message.approvalOpenElement ?? null,
				);
			}
		});
	};

	const editDraft = status === "pending" && draft?.type === "edit" && draft;
	const changesDraft =
		status === "pending" && draft?.type === "changes" && draft;
	const approveEdited = () => {
		if (!editDraft || isSendingRequest) return;
		void resolve({
			type: "approve",
			arguments: {
				...(toolCall.arguments as object),
				...editDraft.values,
			},
		});
	};
	const changesReason = changesDraft ? changesDraft.reason.trim() : "";
	const canSendChanges = !isSendingRequest && !isBusy && !!changesReason;
	const sendChanges = () => {
		if (canSendChanges)
			void resolve({ type: "reject", reason: changesReason });
	};
	const cancelButton = (
		<Button
			variant="default"
			size="xs"
			disabled={isSendingRequest}
			onClick={() => {
				clearErrorMessage();
				setDraft(null);
			}}>
			Cancel
		</Button>
	);

	return (
		<Card withBorder padding="sm">
			<Card.Section withBorder inheritPadding py="sm">
				<Stack gap={4}>
					<Group gap={4} wrap="nowrap">
						{STATUS_ICONS[status]}
						<Text size="md" fw={500} lh={1}>
							{status === "pending"
								? `Allow ${toolName}?`
								: `Asked to ${toolName}`}
						</Text>
					</Group>
					{location && <ToolCallLocation location={location} />}
				</Stack>
			</Card.Section>

			<Card.Section withBorder inheritPadding py="xs">
				{editDraft ? (
					// As far apart as Typography's paragraphs, so the card keeps its layout.
					<Stack gap="lg">
						{parts.map(({ name, markdown: text }, index) =>
							name ? (
								<SubmitTextarea
									key={name}
									aria-label={`${name.charAt(0).toUpperCase()}${name.slice(1)}`}
									size="md"
									maxRows={12}
									value={
										editDraft.values[name] ??
										callArguments[name]
									}
									disabled={isSendingRequest}
									onSubmit={approveEdited}
									onChange={e =>
										setDraft({
											type: "edit",
											values: {
												...editDraft.values,
												[name]: e.currentTarget.value,
											},
										})
									}
								/>
							) : (
								<AiMarkdown key={index} markdown={text} />
							),
						)}
					</Stack>
				) : (
					<AiMarkdown
						markdown={parts.map(part => part.markdown).join("")}
					/>
				)}
			</Card.Section>

			<Card.Section withBorder inheritPadding py="xs">
				<Stack gap="xs">
					{changesDraft && (
						<SubmitTextarea
							label="What should change?"
							placeholder="e.g. Ask for the cause, not the date"
							maxRows={6}
							autoFocus
							value={changesDraft.reason}
							disabled={isSendingRequest}
							onSubmit={sendChanges}
							onChange={e =>
								setDraft({
									type: "changes",
									reason: e.currentTarget.value,
								})
							}
						/>
					)}
					{errorMessage && (
						<Text size="xs" c="red">
							{errorMessage}
						</Text>
					)}
					{resultMarkdown && (
						<ToolCallResult markdown={resultMarkdown} />
					)}
					{rejectionReason && (
						<Group gap={4} wrap="nowrap" align="start" c="dimmed">
							<AskForChangesIcon
								size={14}
								style={{ flexShrink: 0, marginTop: 2 }}
							/>
							<Text
								size="xs"
								miw={0}
								style={{
									whiteSpace: "pre-wrap",
									overflowWrap: "anywhere",
								}}>
								{`You asked: “${rejectionReason}”`}
							</Text>
						</Group>
					)}
					{editDraft ? (
						<Group justify="flex-end" gap="xs">
							{cancelButton}
							<Button
								size="xs"
								leftSection={<ApproveIcon size={14} />}
								disabled={isSendingRequest}
								onClick={approveEdited}>
								Approve edited
							</Button>
						</Group>
					) : changesDraft ? (
						<Group justify="flex-end" gap="xs">
							{cancelButton}
							<Button
								size="xs"
								disabled={!canSendChanges}
								onClick={sendChanges}>
								Reject and send
							</Button>
						</Group>
					) : (
						<Group justify="flex-end" gap="xs">
							{status === "pending" && (
								<Group gap={4} mr="auto">
									{parts.some(part => part.name) && (
										<DraftAction
											label="Edit"
											icon={<EditIcon size={16} />}
											disabled={
												isSendingRequest || isBusy
											}
											onClick={() =>
												setDraft({
													type: "edit",
													values: {},
												})
											}
										/>
									)}
									{onAskForChanges && (
										<DraftAction
											label="Reject and say what to change"
											icon={
												<AskForChangesIcon size={16} />
											}
											disabled={
												isSendingRequest || isBusy
											}
											onClick={() =>
												setDraft({
													type: "changes",
													reason: "",
												})
											}
										/>
									)}
								</Group>
							)}
							<DecisionButton
								status={status}
								decision="rejected"
								disabled={isSendingRequest}
								onClick={() => void resolve({ type: "reject" })}
							/>
							<DecisionButton
								status={status}
								decision="approved"
								disabled={isSendingRequest}
								onClick={() =>
									void resolve({ type: "approve" })
								}
							/>
						</Group>
					)}
				</Stack>
			</Card.Section>
		</Card>
	);
}

export default ToolApprovalCard;
