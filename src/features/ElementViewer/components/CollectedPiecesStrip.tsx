import { useRef } from "react";
import {
	ActionIcon,
	Box,
	Button,
	Group,
	Image,
	ScrollArea,
	Stack,
	Text,
	UnstyledButton,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import {
	CloseIcon,
	CollapseIcon,
	ExpandIcon,
	MoveDownIcon,
	MoveUpIcon,
} from "../../../config/icons";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import {
	COMPACT_SPACING,
	FLOATING_MENU_ATTRIBUTE,
} from "../../../components/FloatingMenuBar/floatingMenuBarItems";
import { runReadingCommand } from "../../../commands/readingCommands";
import { CREATE_COLLECTED_EXTRACT_SHORTCUT } from "../../../config/shortcuts";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	pieceHovered,
	pieceMoved,
	pieceRemoved,
} from "../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectHoveredPieceId,
} from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { THIN_SCROLLBAR_SIZE } from "../../../theme";
import { CollectedPiece } from "../../../types/elements/collectedPiece";

// Not under `collected-pieces.`, whose keys are elements' saved pieces.
const EXPANDED_STORAGE_KEY = "collected-pieces-expanded";
// About four pieces of a line or two before the list scrolls; a menu with less room shrinks it further.
const LIST_MAX_HEIGHT = "12.5rem";
const PIECE_TEXT_ATTRIBUTE = "data-piece-text";

/** A press anywhere on the strip, as the menu closes once the editor loses the focus. */
const preventFocusSteal = (event: React.MouseEvent) => event.preventDefault();

/** A column that may shrink below its content, so a menu capped in height shrinks the list inside. */
const shrinkingColumn: React.CSSProperties = {
	display: "flex",
	flexDirection: "column",
	minHeight: 0,
};

/** The selection menus' last part while pieces are collected: their count, the list (opened as last left) and Create extract. */
export default function CollectedPiecesStrip({
	above = false,
}: {
	/** Whether it comes before the menu's buttons, its list then opening upwards. */
	above?: boolean;
}) {
	const dispatch = useAppDispatch();
	const pieces = useAppSelector(selectCollectedPieces);
	const [expanded, setExpanded] = useLocalStorage({
		key: EXPANDED_STORAGE_KEY,
		defaultValue: false,
		// Read at once, as it remounts per element and would animate from the default each time.
		getInitialValueInEffect: false,
	});

	if (pieces.length === 0) return null;

	const ToggleIcon = expanded ? CollapseIcon : ExpandIcon;

	const header = (
		<Group
			gap="xs"
			wrap="nowrap"
			px="xs"
			py={COMPACT_SPACING}
			style={{ flexShrink: 0 }}>
			<Button
				variant="subtle"
				color="gray"
				size="xs"
				fz="sm"
				fw="normal"
				justify="flex-start"
				aria-expanded={expanded}
				onClick={() => setExpanded(!expanded)}
				rightSection={<ToggleIcon size={12} />}
				style={{
					flex: 1,
					minWidth: 0,
					color: "var(--mantine-color-text)",
				}}>
				{pieces.length === 1 ? "1 piece" : `${pieces.length} pieces`}
			</Button>
			<AppTooltip
				label="Create one extract from the pieces"
				shortcut={CREATE_COLLECTED_EXTRACT_SHORTCUT}
				touch>
				<Button
					variant="default"
					size="xs"
					fz="sm"
					fw="normal"
					aria-label="Create extract"
					onClick={() =>
						dispatch(
							runReadingCommand({
								type: "create-collected-extract",
							}),
						)
					}>
					Create
				</Button>
			</AppTooltip>
		</Group>
	);

	return (
		<Box
			bg="light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-6))"
			onMouseDown={preventFocusSteal}
			style={{
				...shrinkingColumn,
				flexDirection: above ? "column-reverse" : "column",
				[above ? "borderBottom" : "borderTop"]:
					"1px solid var(--mantine-color-default-border)",
			}}>
			{header}
			{expanded && <PieceList pieces={pieces} above={above} />}
		</Box>
	);
}

/** Keeps the wheel from the PDF's Stage, which would scroll the page instead of the list; Ctrl/Cmd still zooms. */
function isolateWheel(element: HTMLElement | null) {
	if (!element) return;
	// Native, as the Stage's own listener runs before React's.
	const stop = (event: WheelEvent) => {
		if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
	};
	element.addEventListener("wheel", stop, { passive: true });
	return () => element.removeEventListener("wheel", stop);
}

function PieceList({
	pieces,
	above,
}: {
	pieces: CollectedPiece[];
	above: boolean;
}) {
	const dispatch = useAppDispatch();
	const listRef = useRef<HTMLDivElement>(null);
	const hoveredPieceId = useAppSelector(selectHoveredPieceId);

	/** Removes a piece; when that takes the keyboard focus with it, moves it to the next one, or back to the menu's buttons. */
	function removePiece(id: string, index: number) {
		const list = listRef.current;
		const menu = list?.closest(`[${FLOATING_MENU_ATTRIBUTE}]`);
		const hadFocus = list?.contains(document.activeElement);
		dispatch(pieceRemoved(id));
		if (!hadFocus) return;
		requestAnimationFrame(() => {
			const texts = listRef.current?.querySelectorAll<HTMLElement>(
				`[${PIECE_TEXT_ATTRIBUTE}]`,
			);
			const target =
				texts?.[Math.min(index, texts.length - 1)] ??
				menu?.querySelector<HTMLElement>("button");
			target?.focus();
		});
	}

	return (
		// The scrollbar sits in a gutter right of the cards, so it never covers them.
		<Box
			ref={isolateWheel}
			pl="xs"
			{...{ [above ? "pt" : "pb"]: "xs" }}
			style={shrinkingColumn}>
			{/* `contain` keeps the wheel from scrolling the book once the list reaches an end. */}
			<ScrollArea.Autosize
				mah={LIST_MAX_HEIGHT}
				overscrollBehavior="contain"
				scrollbarSize={THIN_SCROLLBAR_SIZE}
				style={{ minHeight: 0 }}
				// Else the browser scrolls along with a moved piece.
				viewportProps={{ style: { overflowAnchor: "none" } }}>
				<Stack
					ref={listRef}
					gap={COMPACT_SPACING}
					pr="xs"
					role="list"
					aria-label="Collected pieces">
					{pieces.map((piece, index) => (
						<Group
							key={piece.id}
							role="listitem"
							gap={COMPACT_SPACING}
							wrap="nowrap"
							align="flex-start"
							p={COMPACT_SPACING}
							onPointerEnter={() =>
								dispatch(pieceHovered(piece.id))
							}
							onPointerLeave={() => dispatch(pieceHovered(null))}
							onFocus={() => dispatch(pieceHovered(piece.id))}
							onBlur={() => dispatch(pieceHovered(null))}
							style={{
								borderRadius: "var(--mantine-radius-md)",
								background: "var(--mantine-color-body)",
								// Yellow while pointed at, as the piece's outline in the source turns solid.
								border: `1px solid ${
									piece.id === hoveredPieceId
										? "var(--mantine-color-yellow-filled)"
										: "var(--mantine-color-default-border)"
								}`,
								boxShadow: "var(--mantine-shadow-xs)",
							}}>
							{/* Its first button centred on the text's first line. */}
							<Stack gap={0} mt={COMPACT_SPACING}>
								<PieceButton
									label="Move up"
									size="sm"
									disabled={index === 0}
									onClick={() =>
										dispatch(
											pieceMoved({
												id: piece.id,
												toIndex: index - 1,
											}),
										)
									}>
									<MoveUpIcon size={14} />
								</PieceButton>
								<PieceButton
									label="Move down"
									size="sm"
									disabled={index === pieces.length - 1}
									onClick={() =>
										dispatch(
											pieceMoved({
												id: piece.id,
												toIndex: index + 1,
											}),
										)
									}>
									<MoveDownIcon size={14} />
								</PieceButton>
							</Stack>
							<AppTooltip
								label="Show in the source"
								openDelay={500}>
								<UnstyledButton
									{...{ [PIECE_TEXT_ATTRIBUTE]: true }}
									onClick={() =>
										dispatch(
											runReadingCommand({
												type: "reveal-collected-piece",
												pieceId: piece.id,
											}),
										)
									}
									style={{
										flex: 1,
										minWidth: 0,
										display: "flex",
										alignItems: "flex-start",
										gap: COMPACT_SPACING,
										borderRadius:
											"var(--mantine-radius-sm)",
									}}>
									{piece.imageSrc && (
										<Image
											src={piece.imageSrc}
											alt=""
											w="calc(var(--mantine-spacing-xl) * 1.25)"
											h="var(--mantine-spacing-xl)"
											radius="sm"
											fit="cover"
										/>
									)}
									<Text
										component="span"
										size="sm"
										py={COMPACT_SPACING}
										style={{
											flex: 1,
											minWidth: 0,
											overflowWrap: "anywhere",
										}}>
										{piece.preview || "Image"}
									</Text>
								</UnstyledButton>
							</AppTooltip>
							<PieceButton
								label="Remove piece"
								size="md"
								onClick={() => removePiece(piece.id, index)}>
								<CloseIcon size={14} />
							</PieceButton>
						</Group>
					))}
				</Stack>
			</ScrollArea.Autosize>
		</Box>
	);
}

interface PieceButtonProps {
	label: string;
	size: "sm" | "md";
	disabled?: boolean;
	onClick: () => void;
	children: React.ReactNode;
}

/** A row's quiet icon button; disabled, it fades without the filled box Mantine gives it. */
function PieceButton({
	label,
	size,
	disabled,
	onClick,
	children,
}: PieceButtonProps) {
	return (
		<AppTooltip label={label}>
			<ActionIcon
				variant="subtle"
				color="gray"
				size={size}
				aria-label={label}
				// Not `disabled`, as a press on it would take the focus from the editor.
				{...(disabled
					? { "data-disabled": true, "aria-disabled": true }
					: { onClick })}
				style={
					disabled
						? {
								color: "var(--mantine-color-disabled-color)",
								background: "transparent",
							}
						: undefined
				}>
				{children}
			</ActionIcon>
		</AppTooltip>
	);
}
