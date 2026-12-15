import { ReactNode, useMemo } from "react";
import { Box, Button, Card, Group, Stack, Text } from "@mantine/core";
import {
	ApprovalPendingIcon,
	ApproveIcon,
	ApprovedIcon,
	RejectIcon,
	RejectedIcon,
} from "../../../config/icons";
import {
	ApprovalStatus,
	ToolCallContentDto,
} from "../../../api/aiIntegration/dto/messageDto";
import { resolveToolApproval } from "../../../api/aiIntegration/api/aiApi";
import useApi from "../../../hooks/useApi";
import { ResolvedApproval } from "../utils/buildDisplayMessages";
import AiMarkdown from "./AiMarkdown";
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
	onResolved?: OnToolApprovalResolved;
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
	onResolved,
}: ToolApprovalCardProps) {
	const { callApi, isSendingRequest, errorMessage } = useApi();
	const toolName = toolCall.name.replace(/_/g, " ");

	const resolve = (approved: boolean) =>
		callApi(async () => {
			const message = await resolveToolApproval(messageId, approved);
			const resolved =
				message.content.type === "toolCall"
					? message.content.value.approval?.status
					: undefined;
			if (resolved) {
				onResolved?.(messageId, {
					status: resolved,
					resultMarkdown: message.approvalResultMarkdown,
				});
			}
		});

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
				<AiMarkdown markdown={markdown} />
			</Card.Section>

			<Card.Section withBorder inheritPadding py="xs">
				<Stack gap="xs">
					{errorMessage && (
						<Text size="xs" c="red">
							{errorMessage}
						</Text>
					)}
					{resultMarkdown && (
						<ToolCallResult markdown={resultMarkdown} />
					)}
					<Group justify="flex-end" gap="xs">
						<DecisionButton
							status={status}
							decision="rejected"
							disabled={isSendingRequest}
							onClick={() => void resolve(false)}
						/>
						<DecisionButton
							status={status}
							decision="approved"
							disabled={isSendingRequest}
							onClick={() => void resolve(true)}
						/>
					</Group>
				</Stack>
			</Card.Section>
		</Card>
	);
}

export default ToolApprovalCard;
