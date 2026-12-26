import { ReactNode, useMemo, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import {
	ActionIcon,
	Box,
	Button,
	Card,
	Group,
	Menu,
	Stack,
	Text,
} from "@mantine/core";
import {
	ApprovalPendingIcon,
	ApproveIcon,
	ApprovedIcon,
	AskForChangesIcon,
	EditIcon,
	MoreActionsIcon,
	RejectedIcon,
	UndoIcon,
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
import { capitalize, toolWording } from "../utils/toolWording";
import AiMarkdown from "./AiMarkdown";
import SubmitTextarea from "./SubmitTextarea";
import ElementNodeIcon from "../../../components/ElementNodeIcon/ElementNodeIcon";
import {
	ELEMENT_REFERENCE_TAG,
	parseElementReference,
} from "../../../api/aiIntegration/dto/elementReference";
import ToolCallLocation from "./ToolCallLocation";
import { ElementId } from "../../../types/elements/elementId";
import styles from "./ToolApprovalCard.module.css";

export type OnToolApprovalResolved = (
	messageId: string,
	resolved: ResolvedApproval,
) => void;

/** Sends the AI what to change about a call the user rejected, with the element it was made on. */
export type OnAskForChanges = (
	reason: string,
	elementId: ElementId | null,
) => void;

/** How long a decision may take before the card greys out, as it would only flicker for a quick one. */
const SLOW_REQUEST_MS = 300;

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

/** In words only, on every card: icons in the row are for its other actions. */
const DECISIONS = {
	approved: {
		label: "Approve",
		chosenLabel: "Approved",
		chosenVariant: "filled",
		color: undefined,
		ring: "var(--mantine-primary-color-light)",
	},
	rejected: {
		label: "Reject",
		chosenLabel: "Rejected",
		chosenVariant: "light",
		color: "red",
		ring: undefined,
	},
} as const;

/** One of the two choices once decided: the chosen one stays filled and the other recedes. */
function ResolvedDecision({
	decision,
	chosen,
}: {
	decision: keyof typeof DECISIONS;
	chosen: boolean;
}) {
	const { label, chosenLabel, chosenVariant, color, ring } =
		DECISIONS[decision];
	// A `div`, since a resolved decision can't be clicked again.
	return (
		<Button
			component="div"
			variant={chosen ? chosenVariant : "subtle"}
			color={chosen ? color : "gray"}
			c={chosen ? undefined : "dimmed"}
			size="xs"
			style={{
				pointerEvents: "none",
				boxShadow: chosen && ring ? `0 0 0 2px ${ring}` : undefined,
			}}>
			{chosen ? chosenLabel : label}
		</Button>
	);
}

/** The other things to do with a waiting call; an action left out isn't offered. */
function MoreActionsMenu({
	disabled,
	onEdit,
	onAskForChanges,
}: {
	disabled: boolean;
	onEdit?: () => void;
	onAskForChanges?: () => void;
}) {
	if (!onEdit && !onAskForChanges) return null;
	return (
		<Menu position="bottom-start">
			<Menu.Target>
				<ActionIcon
					variant="subtle"
					color="gray"
					className={styles.icon}
					disabled={disabled}
					aria-label="More actions">
					<MoreActionsIcon size={16} weight="bold" />
				</ActionIcon>
			</Menu.Target>
			<Menu.Dropdown>
				{onEdit && (
					<Menu.Item
						leftSection={<EditIcon size={14} />}
						onClick={onEdit}>
						Edit
					</Menu.Item>
				)}
				{onAskForChanges && (
					<Menu.Item
						leftSection={<AskForChangesIcon size={14} />}
						onClick={onAskForChanges}>
						Reject and say what to change
					</Menu.Item>
				)}
			</Menu.Dropdown>
		</Menu>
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
			<Box miw={0}>
				<AiMarkdown markdown={markdown} size="xs" />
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
	const [wasSending] = useDebouncedValue(isSendingRequest, SLOW_REQUEST_MS);
	const isSlow = isSendingRequest && wasSending;
	const [draft, setDraft] = useState<Draft | null>(null);
	const { action } = toolWording(toolCall.name);
	const parts = parseApprovalParts(markdown);
	const callArguments = toolCall.arguments as Record<string, string>;

	const resolve = async (decision: ApprovalDecisionDto) => {
		if (isSendingRequest) return;
		clearErrorMessage();
		await callApi(async () => {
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
		if (!editDraft) return;
		void resolve({
			type: "approve",
			arguments: {
				...(toolCall.arguments as object),
				...editDraft.values,
			},
		});
	};
	const changesReason = changesDraft ? changesDraft.reason.trim() : "";
	const canSendChanges = !isSlow && !isBusy && !!changesReason;
	const sendChanges = () => {
		if (canSendChanges)
			void resolve({ type: "reject", reason: changesReason });
	};
	const cancelButton = (
		<Button
			variant="default"
			size="xs"
			disabled={isSlow}
			onClick={() => {
				clearErrorMessage();
				setDraft(null);
			}}>
			Cancel
		</Button>
	);

	return (
		<Card withBorder padding="sm" className={styles.card}>
			<Card.Section withBorder inheritPadding py="xs">
				<Stack gap={4}>
					<Group gap={4} wrap="nowrap">
						<Box display="flex" style={{ flexShrink: 0 }}>
							{STATUS_ICONS[status]}
						</Box>
						<Text size="sm" fw={500}>
							{status === "pending"
								? `${capitalize(action)}?`
								: `Asked to ${action}`}
						</Text>
					</Group>
					{location && <ToolCallLocation location={location} />}
				</Stack>
			</Card.Section>

			<Card.Section withBorder inheritPadding py="xs">
				<Stack gap="sm">
					{parts.map(({ label, name, markdown: text }, index) => (
						<div key={index}>
							{label && (
								<Text size="xs" fw={500} c="dimmed" mb={2}>
									{label}
								</Text>
							)}
							{editDraft && name ? (
								<SubmitTextarea
									aria-label={label}
									maxRows={12}
									value={
										editDraft.values[name] ??
										callArguments[name]
									}
									disabled={isSlow}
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
								<AiMarkdown markdown={text} />
							)}
						</div>
					))}
				</Stack>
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
							disabled={isSlow}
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
						<Group
							justify="flex-end"
							gap="xs"
							className={styles.actions}>
							{cancelButton}
							<Button
								size="xs"
								disabled={isSlow}
								onClick={approveEdited}>
								Approve edited
							</Button>
						</Group>
					) : changesDraft ? (
						<Group
							justify="flex-end"
							gap="xs"
							className={styles.actions}>
							{cancelButton}
							<Button
								size="xs"
								disabled={!canSendChanges}
								onClick={sendChanges}>
								Reject and send
							</Button>
						</Group>
					) : (
						<Group
							justify="flex-end"
							gap="xs"
							className={styles.actions}>
							{status === "rejected" && (
								<AppTooltip label="Undo rejection" touch>
									<ActionIcon
										variant="subtle"
										color="gray"
										className={styles.icon}
										disabled={isSlow}
										onClick={() =>
											void resolve({
												type: "undoRejection",
											})
										}
										aria-label="Undo rejection">
										<UndoIcon size={16} />
									</ActionIcon>
								</AppTooltip>
							)}
							{status === "pending" && (
								<MoreActionsMenu
									disabled={isSlow || isBusy}
									onEdit={
										parts.some(part => part.name)
											? () =>
													setDraft({
														type: "edit",
														values: {},
													})
											: undefined
									}
									onAskForChanges={
										onAskForChanges &&
										(() =>
											setDraft({
												type: "changes",
												reason: "",
											}))
									}
								/>
							)}
							{status === "pending" ? (
								<>
									<Button
										variant="default"
										size="xs"
										disabled={isSlow}
										onClick={() =>
											void resolve({ type: "reject" })
										}>
										Reject
									</Button>
									<Button
										size="xs"
										disabled={isSlow}
										onClick={() =>
											void resolve({ type: "approve" })
										}>
										Approve
									</Button>
								</>
							) : (
								<>
									<ResolvedDecision
										decision="rejected"
										chosen={status === "rejected"}
									/>
									<ResolvedDecision
										decision="approved"
										chosen={status === "approved"}
									/>
								</>
							)}
						</Group>
					)}
				</Stack>
			</Card.Section>
		</Card>
	);
}

export default ToolApprovalCard;
