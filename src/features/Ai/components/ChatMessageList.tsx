import { ActionIcon, Box } from "@mantine/core";
import {
	observeElementOffset,
	Range,
	useVirtualizer,
	Virtualizer,
} from "@tanstack/react-virtual";
import { KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { LatestMessagesIcon } from "../../../config/icons";
import { useFocusedRow } from "../../../hooks/useFocusedRow";
import { useIsCoarsePointer } from "../../../hooks/useIsCoarsePointer";
import { DisplayMessage } from "../utils/buildDisplayMessages";
import { estimateMessageHeight } from "../utils/estimateMessageHeight";
import MessageBubble from "./MessageBubble";
import { OnAskForChanges, OnToolApprovalResolved } from "./ToolApprovalCard";

const OVERSCAN_MESSAGES = 4;
/** How near its end, in pixels, the chat follows a reply being written. */
const FOLLOW_DISTANCE = 70;

function messageId(message: DisplayMessage) {
	return message.id;
}

/**
 * Opens the chat at its end, so the messages there are the first to mount. Says where that is, as one that fits never
 * scrolls, which is all the virtualizer listens for.
 */
function observeOffsetFromEnd(
	virtualizer: Virtualizer<HTMLDivElement, Element>,
	onOffset: (offset: number, isScrolling: boolean) => void,
) {
	const viewport = virtualizer.scrollElement;
	if (viewport) {
		viewport.scrollTop = viewport.scrollHeight;
		onOffset(viewport.scrollTop, false);
	}
	return observeElementOffset(virtualizer, onOffset);
}

/** Whether a key pressed in the chat scrolls it up, rather than being typed in a field or used by a menu. */
function scrollsUp(event: KeyboardEvent<HTMLElement>) {
	const { target, currentTarget, key, shiftKey } = event;
	if (event.defaultPrevented || !(target instanceof HTMLElement))
		return false;
	// A menu's keys bubble here from its portal.
	if (!currentTarget.contains(target)) return false;
	if (target.closest("input, textarea, select, [contenteditable]"))
		return false;
	return (
		["ArrowUp", "PageUp", "Home"].includes(key) ||
		(key === " " && shiftKey && !target.closest("button"))
	);
}

interface ChatMessageListProps {
	messages: DisplayMessage[];
	onToolApprovalResolved?: OnToolApprovalResolved;
	onAskForChanges?: OnAskForChanges;
	isBusy?: boolean;
	onBranchMessage?: (messageId: string) => void;
}

/** One chat's messages, from its end, mounting only those near the scroll position. */
function ChatMessageList({
	messages,
	onToolApprovalResolved,
	onAskForChanges,
	isBusy = false,
	onBranchMessage,
}: ChatMessageListProps) {
	// The virtualizer changes in place, so the compiler would keep showing its first rows.
	"use no memo";

	const coarsePointer = useIsCoarsePointer();
	const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
	const [isFollowing, setIsFollowing] = useState(true);
	const lastScrollTopRef = useRef(0);
	const touchYRef = useRef(0);
	const isScrollbarHeldRef = useRef(false);
	const { focusProps, rangeExtractor } = useFocusedRow(messages, messageId);

	// Calls awaiting approval stay mounted, as their cards hold what the user is writing on them.
	const extractRange = (range: Range) => {
		const indexes = new Set(rangeExtractor(range));
		messages.forEach(({ approval }, index) => {
			if (approval?.status === "pending") indexes.add(index);
		});
		return [...indexes].sort((a, b) => a - b);
	};

	// Keyed by index, the default, as a message only gets its saved id once the reply ends.
	// eslint-disable-next-line react-hooks/incompatible-library -- skipped by the directive above
	const virtualizer = useVirtualizer({
		count: messages.length,
		getScrollElement: () => viewport,
		estimateSize: index => estimateMessageHeight(messages[index]),
		overscan: OVERSCAN_MESSAGES,
		rangeExtractor: extractRange,
		anchorTo: "end",
		followOnAppend: true,
		scrollEndThreshold: isFollowing ? FOLLOW_DISTANCE : 0,
		observeElementOffset: observeOffsetFromEnd,
	});

	const { scrollToEnd } = virtualizer;
	useLayoutEffect(() => {
		if (!viewport) return;
		scrollToEnd();

		// Stays at the end when the prompt's box or an on-screen keyboard takes some of its height.
		let height = viewport.clientHeight;
		const observer = new ResizeObserver(() => {
			const distance =
				viewport.scrollHeight - viewport.scrollTop - height;
			height = viewport.clientHeight;
			if (distance <= FOLLOW_DISTANCE) scrollToEnd();
		});
		observer.observe(viewport);
		return () => observer.disconnect();
	}, [viewport, scrollToEnd]);

	const updateFollowing = ({
		scrollTop,
		scrollHeight,
		clientHeight,
	}: HTMLDivElement) => {
		const distance = scrollHeight - scrollTop - clientHeight;
		const hasMovedUp = scrollTop < lastScrollTopRef.current;
		lastScrollTopRef.current = scrollTop;
		// A reply being read back is only followed again from its very end.
		if (distance <= (isBusy ? 1 : FOLLOW_DISTANCE)) setIsFollowing(true);
		else if (
			hasMovedUp &&
			(distance > FOLLOW_DISTANCE ||
				(isBusy && isScrollbarHeldRef.current))
		)
			setIsFollowing(false);
	};

	// The position alone doesn't tell, as the growing reply moves it down again before it's read.
	const stopFollowingReply = () => {
		if (isBusy && viewport && viewport.scrollTop > 0) setIsFollowing(false);
	};

	const showCall = (callId: string) => {
		const index = messages.findIndex(
			({ approval }) => approval?.messageId === callId,
		);
		if (index >= 0) virtualizer.scrollToIndex(index, { align: "center" });
	};

	return (
		<Box pos="relative" flex={1} mih={0}>
			{/* Not a `ScrollArea`, which watches the list's height too, so each measured message logged a ResizeObserver error. */}
			<Box
				ref={setViewport}
				h="100%"
				// Into the panel's padding, so the scrollbar is at its edge; where it takes no space (touch), padding keeps the messages clear.
				w="calc(100% + var(--mantine-spacing-sm))"
				pr={coarsePointer ? "sm" : 0}
				// Takes the focus on a click, so the keys scrolling it are heard.
				tabIndex={-1}
				onScroll={event => updateFollowing(event.currentTarget)}
				onWheel={({ deltaY }) => {
					if (deltaY < 0) stopFollowingReply();
				}}
				onKeyDown={event => {
					if (scrollsUp(event)) stopFollowingReply();
				}}
				onPointerDown={({ target, currentTarget }) => {
					// The messages cover all of it but its scrollbar.
					isScrollbarHeldRef.current = target === currentTarget;
				}}
				onPointerUp={() => {
					isScrollbarHeldRef.current = false;
				}}
				onTouchStart={({ touches }) => {
					touchYRef.current = touches[0].clientY;
				}}
				onTouchMove={({ touches }) => {
					if (touches[0].clientY > touchYRef.current)
						stopFollowingReply();
					touchYRef.current = touches[0].clientY;
				}}
				style={{
					overflowY: "auto",
					outline: "none",
					scrollbarGutter: "stable",
				}}>
				<div
					{...focusProps}
					style={{
						height: virtualizer.getTotalSize(),
						position: "relative",
					}}>
					{virtualizer
						.getVirtualItems()
						.map(({ index, key, start }) => {
							const message = messages[index];
							return (
								<Box
									key={key}
									ref={virtualizer.measureElement}
									data-index={index}
									pb={index < messages.length - 1 ? "sm" : 0}
									style={{
										position: "absolute",
										top: 0,
										left: 0,
										width: "100%",
										transform: `translateY(${start}px)`,
									}}>
									<MessageBubble
										id={message.id}
										content={message.content}
										callState={message.callState}
										isStreaming={message.isStreaming}
										contextSnippets={
											message.contextSnippets
										}
										pictures={message.pictures}
										toolLocation={message.toolLocation}
										approval={message.approval}
										rejectedCall={message.rejectedCall}
										onShowCall={showCall}
										onToolApprovalResolved={
											onToolApprovalResolved
										}
										onAskForChanges={onAskForChanges}
										isBusy={isBusy}
										onBranch={
											onBranchMessage &&
											(() => onBranchMessage(message.id))
										}
									/>
								</Box>
							);
						})}
				</div>
			</Box>
			{!isFollowing && (
				<AppTooltip label="Go to the latest message">
					<ActionIcon
						variant="default"
						size="lg"
						radius="xl"
						pos="absolute"
						bottom="var(--mantine-spacing-xs)"
						left="50%"
						style={{
							transform: "translateX(-50%)",
							boxShadow: "var(--mantine-shadow-sm)",
						}}
						onClick={() => scrollToEnd()}
						aria-label="Go to the latest message">
						<LatestMessagesIcon size={18} />
					</ActionIcon>
				</AppTooltip>
			)}
		</Box>
	);
}

export default ChatMessageList;
