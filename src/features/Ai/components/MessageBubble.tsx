import {
	ActionIcon,
	Box,
	Collapse,
	CopyButton,
	Group,
	Loader,
	Paper,
	Stack,
	Text,
	UnstyledButton,
} from "@mantine/core";
import {
	useFocusWithin,
	useHover,
	useLocalStorage,
	useMergedRef,
} from "@mantine/hooks";
import { createElement, CSSProperties, ReactNode } from "react";
import {
	AI_TOOL_ICONS,
	AskForChangesIcon,
	BranchAiChatIcon,
	CopiedIcon,
	CopyTextIcon,
	ErrorIcon,
	GenericFileIcon,
	SearchIcon,
} from "../../../config/icons";
import { MessageContentDto } from "../../../api/aiIntegration/dto/messageDto";
import { DisplayMessage } from "../utils/buildDisplayMessages";
import AiMarkdown from "./AiMarkdown";
import ToolApprovalCard, {
	OnAskForChanges,
	OnToolApprovalResolved,
} from "./ToolApprovalCard";
import ToolCallLocation from "./ToolCallLocation";
import DisclosureCaret from "../../../components/DisclosureCaret/DisclosureCaret";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import { useMotionDuration } from "../../../hooks/useMotionDuration";
import { MOTION_EASING } from "../../../config/motion";
import { readableToolName } from "../utils/readableToolName";
import { RejectedCall } from "../utils/linkRejectedCalls";

interface MessageBubbleProps {
	id: string;
	content: MessageContentDto;
	/** Name of the tool a `toolCall`/`toolResult` bubble belongs to. */
	toolName?: string;
	/** Whether this is the assistant reply currently being streamed in. */
	isStreaming?: boolean;
	/** Text snippets the user selected as additional context, for `human` messages. */
	contextSnippets?: string[];
	toolLocation?: DisplayMessage["toolLocation"];
	approval?: DisplayMessage["approval"];
	rejectedCall?: DisplayMessage["rejectedCall"];
	/** Scrolls to the call with this message id. */
	onShowCall?: (messageId: string) => void;
	onToolApprovalResolved?: OnToolApprovalResolved;
	onAskForChanges?: OnAskForChanges;
	/** Whether the AI is still replying. */
	isBusy?: boolean;
	/** Copies the chat up to and including this message into a new chat; omitted while it can't be branched. */
	onBranch?: () => void;
}

function toolLabel(toolName: string | undefined, done: boolean): string {
	const readable = toolName ? readableToolName(toolName) : "tool";
	return done ? `Ran ${readable}` : `Running ${readable}…`;
}

function toolIcon(toolName: string | undefined, done: boolean) {
	const Component = done
		? CopiedIcon
		: ((toolName ? AI_TOOL_ICONS[toolName] : null) ?? SearchIcon);
	return createElement(Component, { size: 12 });
}

function ContextSnippets({ id, snippets }: { id: string; snippets: string[] }) {
	const [opened, setOpened] = useLocalStorage({
		key: `ai-message.${id}.context-snippets-opened`,
		defaultValue: false,
	});
	const toggle = () => setOpened(o => !o);

	return (
		<Box
			p="xs"
			style={{
				borderRadius: "var(--mantine-radius-sm)",
				background: "rgba(0, 0, 0, 0.18)",
			}}>
			<UnstyledButton onClick={toggle}>
				<Group gap="xs">
					<DisclosureCaret opened={opened} size={16} />
					<Text size="sm">
						{snippets.length === 1
							? "1 snippet"
							: `${snippets.length} snippets`}
					</Text>
				</Group>
			</UnstyledButton>
			<Collapse expanded={opened} keepMounted={false}>
				<Stack gap="xs" mt="xs">
					{snippets.map((snippet, index) => (
						<Box key={index}>
							<Text fw={700}>Snippet {index + 1}</Text>
							<Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
								{snippet}
							</Text>
						</Box>
					))}
				</Stack>
			</Collapse>
		</Box>
	);
}

/** The rejected call a message asks to change, as a reply quotes what it answers; a click shows the call. */
function RejectedCallLink({
	call: { messageId, toolName, text },
	onShow,
}: {
	call: RejectedCall;
	onShow?: (messageId: string) => void;
}) {
	const name = toolName ? readableToolName(toolName) : "tool";
	return (
		<UnstyledButton
			px="xs"
			py={4}
			onClick={() => onShow?.(messageId)}
			style={{
				cursor: "pointer",
				borderRadius: "var(--mantine-radius-sm)",
				background: "rgba(0, 0, 0, 0.18)",
			}}>
			<Group gap={4} wrap="nowrap">
				<AskForChangesIcon size={14} style={{ flexShrink: 0 }} />
				<Text size="xs" truncate>
					{`Rejected ${name}${text ? `: ${text}` : ""}`}
				</Text>
			</Group>
		</UnstyledButton>
	);
}

function CopyMessageButton({ text }: { text: string }) {
	return (
		<CopyButton value={text}>
			{({ copied, copy }) => (
				<AppTooltip label={copied ? "Copied" : "Copy message"}>
					<ActionIcon
						variant="transparent"
						color="gray"
						size="sm"
						onClick={copy}
						aria-label="Copy message">
						{copied ? (
							<CopiedIcon size={16} />
						) : (
							<CopyTextIcon size={16} />
						)}
					</ActionIcon>
				</AppTooltip>
			)}
		</CopyButton>
	);
}

interface MessageWithActionsProps {
	align: "flex-start" | "flex-end";
	text: string;
	showActions?: boolean;
	onBranch?: () => void;
	style?: CSSProperties;
	children: ReactNode;
}

// The actions show on hover or keyboard focus, and always on touch, which can't hover.
function MessageWithActions({
	align,
	text,
	showActions = true,
	onBranch,
	style,
	children,
}: MessageWithActionsProps) {
	const { hovered, ref: hoverRef } = useHover<HTMLDivElement>();
	const { focused, ref: focusRef } = useFocusWithin<HTMLDivElement>();
	const ref = useMergedRef(hoverRef, focusRef);
	const isCoarsePointer = useIsCoarsePointer();
	const duration = useMotionDuration();
	const visible = hovered || focused || isCoarsePointer;

	return (
		<Stack ref={ref} align={align} gap={2} style={style}>
			{children}
			{showActions && (
				<Group
					gap={2}
					wrap="nowrap"
					style={{
						opacity: visible ? 1 : 0,
						transition: `opacity ${duration}ms ${MOTION_EASING}`,
					}}>
					<CopyMessageButton text={text} />
					{onBranch && (
						<AppTooltip label="Branch in new chat">
							<ActionIcon
								variant="transparent"
								color="gray"
								size="sm"
								onClick={onBranch}
								aria-label="Branch in new chat">
								<BranchAiChatIcon size={16} />
							</ActionIcon>
						</AppTooltip>
					)}
				</Group>
			)}
		</Stack>
	);
}

function MessageBubble({
	id,
	content,
	toolName,
	isStreaming,
	contextSnippets,
	toolLocation,
	approval,
	rejectedCall,
	onShowCall,
	onToolApprovalResolved,
	onAskForChanges,
	isBusy,
	onBranch,
}: MessageBubbleProps) {
	if (content.type === "human") {
		return (
			<MessageWithActions
				align="flex-end"
				text={content.value}
				onBranch={onBranch}>
				<Paper
					withBorder
					p="sm"
					maw="90%"
					bg="var(--mantine-primary-color-filled)"
					c="var(--mantine-primary-color-contrast)">
					<Stack gap="xs">
						{rejectedCall && (
							<RejectedCallLink
								call={rejectedCall}
								onShow={onShowCall}
							/>
						)}
						{contextSnippets && contextSnippets.length > 0 && (
							<ContextSnippets
								id={id}
								snippets={contextSnippets}
							/>
						)}
						<Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
							{content.value}
						</Text>
					</Stack>
				</Paper>
			</MessageWithActions>
		);
	}

	if (content.type === "assistant") {
		if (content.value === "") {
			return (
				<Group justify="flex-start">
					<Paper withBorder p="sm">
						<Loader type="dots" size="sm" />
					</Paper>
				</Group>
			);
		}

		return (
			<MessageWithActions
				align="flex-start"
				text={content.value}
				showActions={!isStreaming}
				onBranch={onBranch}
				style={{ minWidth: 0 }}>
				<Paper withBorder p="sm" maw="90%" style={{ minWidth: 0 }}>
					<AiMarkdown markdown={content.value} />
					{isStreaming && (
						<Group justify="flex-end" mt={4}>
							<Loader type="dots" size="xs" />
						</Group>
					)}
				</Paper>
			</MessageWithActions>
		);
	}

	if (content.type === "document") {
		return (
			<Group justify="flex-end">
				<Paper withBorder p="xs" maw="90%">
					<Group gap="xs" wrap="nowrap">
						{isStreaming ? (
							<Loader size={16} />
						) : (
							<GenericFileIcon size={16} />
						)}
						<Text size="xs" truncate>
							{content.value.fileName}
						</Text>
					</Group>
				</Paper>
			</Group>
		);
	}

	if (content.type === "toolCall" && approval) {
		return (
			<ToolApprovalCard
				messageId={approval.messageId}
				toolCall={content.value}
				status={approval.status}
				location={toolLocation}
				markdown={approval.markdown}
				resultMarkdown={approval.resultMarkdown}
				rejectionReason={approval.rejectionReason}
				onResolved={onToolApprovalResolved}
				onAskForChanges={onAskForChanges}
				isBusy={isBusy}
			/>
		);
	}

	if (content.type === "toolCall" && content.value.invalid) {
		return (
			<Group gap={4} wrap="nowrap">
				<ErrorIcon size={12} />
				<Text size="xs" c="dimmed" fs="italic">
					{`Didn't run ${readableToolName(content.value.name)}: the AI's call was invalid`}
				</Text>
			</Group>
		);
	}

	const done = content.type === "toolResult";
	const name = content.type === "toolCall" ? content.value.name : toolName;

	return (
		<Box>
			<Group gap={4} wrap="nowrap">
				{toolIcon(name, done)}
				<Text size="xs" c="dimmed" fs="italic">
					{toolLabel(name, done)}
				</Text>
				{toolLocation && <ToolCallLocation location={toolLocation} />}
			</Group>
		</Box>
	);
}

export default MessageBubble;
