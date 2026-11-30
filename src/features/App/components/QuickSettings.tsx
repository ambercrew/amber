import { CSSProperties, ReactNode, useState } from "react";
import {
	ActionIcon,
	Box,
	Button,
	Center,
	Divider,
	Group,
	Popover,
	SegmentedControl,
	SimpleGrid,
	Stack,
	Switch,
	Text,
	VisuallyHidden,
} from "@mantine/core";
import { spotlight } from "@mantine/spotlight";
import {
	ArrowsHorizontalIcon,
	ArrowsInLineHorizontalIcon,
	ArrowsOutLineHorizontalIcon,
	CommandIcon,
	EraserIcon,
	GearIcon,
	Icon,
	KeyboardIcon,
	MagnifyingGlassIcon,
	MinusIcon,
	PlusIcon,
	TextAlignLeftIcon,
} from "@phosphor-icons/react";
import {
	QuickSettingsIcon,
	GoToIcon,
	ReadPointIcon,
} from "../../../config/icons";
import MarkSplitButton from "../../ElementViewer/marks/MarkSplitButton";
import {
	OPEN_SETTINGS_SHORTCUT,
	RESET_ZOOM_SHORTCUT,
	SPOTLIGHT_SHORTCUT,
	ZOOM_IN_SHORTCUT,
	ZOOM_OUT_SHORTCUT,
} from "../../../config/shortcuts";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { commandsById } from "../../../commands/commands";
import { useRunCommand } from "../../../commands/useRunCommand";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	useHasTouchScreen,
	useIsCoarsePointer,
} from "../../../hooks/useIsCoarsePointer";
import {
	selectIsHeaderPinned,
	selectIsVirtualKeyboardSuppressed,
	selectOpenMarks,
	selectReadPointSource,
} from "../../../stores/app/appSelectors";
import { selectCanZoomAppWide } from "../../../stores/elements/elementsSelectors";
import { selectSettings } from "../../../stores/settings/settingsSelectors";
import { saveSettings } from "../../../stores/settings/settingsActions";
import { buildUpdateSettingsRequest } from "../../../api/settings/dto/updateSettingsRequestDto";
import { ReadPointSource } from "../../../types/elements/readPointSource";
import { MARK_SLOTS } from "../../../types/elements/learningAssetMark";
import { LineWidth } from "../../../api/settings/dto/settingsDto";
import { useIsSmallScreen } from "../../../hooks/useIsSmallScreen";
import { isMobile } from "../../../utils/tauriUtils";
import { ZOOM_MAX, ZOOM_MIN } from "../../../utils/zoom";

const LABEL = "Quick settings";
const ICON_SIZE = 18;
// The read point's name and source together, so its icon spans both lines.
const ICON_SPAN =
	"calc(var(--mantine-font-size-sm) * var(--mantine-line-height-sm) + var(--mantine-font-size-xs) * var(--mantine-line-height-xs))";

const SOURCE_LABELS: Record<
	ReadPointSource,
	{ status: string; description: string }
> = {
	automatic: {
		status: "Follows your reading",
		description: "Follows your reading as you scroll.",
	},
	extract: {
		status: "Follows extracts",
		description: "Moves with your extracts and clozes.",
	},
	lookup: {
		status: "Kept in place",
		description: "Opened at a spot, so it moves only when you set it.",
	},
	manual: {
		status: "Set by hand",
		description: "Moves only when you set it.",
	},
};

// The read point's actions, run through their commands so they match the shortcuts and the palette.
const READ_POINT_ACTIONS = [
	{
		id: "set-read-point",
		label: "Set the read point here",
		Icon: ReadPointIcon,
	},
	{ id: "go-to-read-point", label: "Go to the read point", Icon: GoToIcon },
	{ id: "clear-read-point", label: "Clear the read point", Icon: EraserIcon },
] as const;

const LINE_WIDTHS: { value: LineWidth; tooltip: string; Icon: Icon }[] = [
	{
		value: "Narrow",
		tooltip: "Narrow lines, easiest to read",
		Icon: ArrowsInLineHorizontalIcon,
	},
	{ value: "Medium", tooltip: "Medium lines", Icon: ArrowsHorizontalIcon },
	{
		value: "Wide",
		tooltip: "Wide lines, fitting the most on screen",
		Icon: ArrowsOutLineHorizontalIcon,
	},
];

// Mantine drops a disabled button's border, which would break a joined group's outline.
const DISABLED_OUTLINED_STYLE: CSSProperties = {
	borderColor: "var(--mantine-color-default-border)",
	background: "transparent",
};

/** One size per kind of control, the same on every device: `input-xs` icons match the `xs` buttons, so a row's controls line up. */
const SIZES = {
	icon: "input-xs",
	choice: "sm",
	switch: "md",
	button: "xs",
	mark: "compact-sm",
} as const;

/** The header's quick settings: what a reader changes or does often, and the way to every command and setting. */
export default function QuickSettings() {
	const [opened, setOpened] = useState(false);
	// Closes as the header scrolls away, so the card doesn't float over the text without its button.
	const headerPinned = useAppSelector(selectIsHeaderPinned);
	const [wasHeaderPinned, setWasHeaderPinned] = useState(headerPinned);
	if (headerPinned !== wasHeaderPinned) {
		setWasHeaderPinned(headerPinned);
		if (!headerPinned) setOpened(false);
	}

	return (
		<Popover
			opened={opened}
			onChange={setOpened}
			// Its content's width, not the room left of where it sits, which would resize it with each move and never settle.
			width="max-content"
			// Fixed, so where it overflows mid-placement never adds page overflow, whose scrollbar would move it again.
			floatingStrategy="fixed"
			shadow="md"
			position="bottom-end"
			// On a narrow screen the card overflows its button's left: shift it into view rather than flip it to
			// bottom-start, which overflows the right, toggling a scrollbar that moves it back and forth.
			middlewares={{
				flip: { crossAxis: false },
				shift: { limiter: undefined },
			}}>
			<Popover.Target>
				{/* Hidden while open, so it doesn't cover the card. */}
				<AppTooltip label={LABEL} disabled={opened}>
					<ActionIcon
						variant={opened ? "light" : "subtle"}
						size="lg"
						aria-label={LABEL}
						onClick={() => setOpened(o => !o)}>
						<QuickSettingsIcon size={ICON_SIZE} />
					</ActionIcon>
				</AppTooltip>
			</Popover.Target>
			{/* At least roomy, and wider still if a row needs it, so no control is ever squeezed past its content. */}
			<Popover.Dropdown
				p="md"
				miw="min(20rem, calc(100vw - 2rem))"
				maw="calc(100vw - 2rem)">
				<QuickSettingsPanel onClose={() => setOpened(false)} />
			</Popover.Dropdown>
		</Popover>
	);
}

interface QuickSettingsPanelProps {
	/** Closes the card, before opening the command palette or Settings over it. */
	onClose: () => void;
}

/** The card's contents: where you are in the text, then how the page shows, then the ways out to commands and Settings. */
export function QuickSettingsPanel({ onClose }: QuickSettingsPanelProps) {
	return (
		<Stack gap="sm">
			<PositionsSection />
			<Divider />
			<Stack gap="xs">
				<ZoomRow />
				<LineWidthRow />
				<KeyboardRow />
			</Stack>
			<Divider />
			<PanelFooter onClose={onClose} />
		</Stack>
	);
}

interface SettingRowProps {
	icon: ReactNode;
	label: string;
	/** Explains the row, or why it's disabled, on hover or tap of its icon and label. */
	tooltip?: string;
	disabled?: boolean;
	children?: ReactNode;
}

function SettingRow({
	icon,
	label,
	tooltip,
	disabled = false,
	children,
}: SettingRowProps) {
	// Only the label gives way in a tight row; the icon and controls keep their size.
	const heading = (
		<Group gap="xs" wrap="nowrap" miw={0}>
			<Box
				c={disabled ? "dimmed" : undefined}
				style={{ flexShrink: 0, display: "flex" }}>
				{icon}
			</Box>
			<Text size="sm" fw={500} c={disabled ? "dimmed" : undefined}>
				{label}
			</Text>
		</Group>
	);

	return (
		<Group justify="space-between" wrap="nowrap" gap="xs">
			{tooltip ? (
				<AppTooltip
					touch
					multiline
					maw="min(15rem, calc(100vw - 2rem))"
					label={tooltip}>
					{heading}
				</AppTooltip>
			) : (
				heading
			)}
			{children && <Box style={{ flexShrink: 0 }}>{children}</Box>}
		</Group>
	);
}

interface IconButtonProps {
	label: string;
	shortcut?: string;
	disabled: boolean;
	onClick: () => void;
	/** As wide as its label, such as the zoom percentage, rather than square. */
	wide?: boolean;
	children: ReactNode;
}

/** An outlined icon button, outlined even while disabled (alone or in an `ActionIcon.Group`). */
function IconButton({
	label,
	shortcut,
	disabled,
	onClick,
	wide = false,
	children,
}: IconButtonProps) {
	return (
		<AppTooltip label={label} shortcut={shortcut}>
			<ActionIcon
				variant="default"
				size={SIZES.icon}
				aria-label={label}
				disabled={disabled}
				w={wide ? "auto" : undefined}
				px={wide ? "xs" : undefined}
				style={disabled ? DISABLED_OUTLINED_STYLE : undefined}
				onClick={onClick}>
				{children}
			</ActionIcon>
		</AppTooltip>
	);
}

/** Where you are in the learning asset: its read point, then its marks. */
function PositionsSection() {
	const source = useAppSelector(selectReadPointSource);
	const marks = useAppSelector(selectOpenMarks);
	const runCommand = useRunCommand();

	return (
		<Stack gap="xs">
			<Group justify="space-between" wrap="nowrap" gap="xs">
				<AppTooltip
					touch
					multiline
					maw="min(15rem, calc(100vw - 2rem))"
					label={
						source
							? SOURCE_LABELS[source].description
							: "Open a learning asset to use its read point and marks."
					}>
					{/* Half the smallest spacing, as the icon's own inner margin already adds to it. */}
					<Group
						gap="calc(var(--mantine-spacing-xs) / 2)"
						wrap="nowrap"
						miw={0}>
						<Box
							c={source ? undefined : "dimmed"}
							style={{ flexShrink: 0, display: "flex" }}>
							<ReadPointIcon
								style={{ width: ICON_SPAN, height: ICON_SPAN }}
							/>
						</Box>
						<Stack gap={0} miw={0}>
							<Text
								size="sm"
								fw={500}
								c={source ? undefined : "dimmed"}>
								Read point
							</Text>
							{/* A dash with none open, so the row keeps its height when one opens. */}
							<Text
								size="xs"
								c="dimmed"
								truncate
								aria-hidden={source ? undefined : true}>
								{source ? SOURCE_LABELS[source].status : "—"}
							</Text>
						</Stack>
					</Group>
				</AppTooltip>
				<Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
					{READ_POINT_ACTIONS.map(({ id, label, Icon }) => (
						<IconButton
							key={id}
							label={label}
							shortcut={commandsById[id].shortcut}
							disabled={!source}
							onClick={() => runCommand(id)}>
							<Icon size={16} />
						</IconButton>
					))}
				</Group>
			</Group>
			<SimpleGrid cols={MARK_SLOTS.length} spacing="xs">
				{MARK_SLOTS.map(slot => {
					const mark = marks?.find(
						candidate => candidate.slot === slot,
					);
					return (
						<MarkSplitButton
							key={slot}
							slot={slot}
							isSet={!!mark}
							progress={mark?.progress ?? null}
							size={SIZES.mark}
							disabled={!marks}
							fill
							onRun={runCommand}
						/>
					);
				})}
			</SimpleGrid>
		</Stack>
	);
}

function ZoomRow() {
	const zoom = useAppSelector(state => selectSettings(state)?.zoomPercentage);
	const canZoomAppWide = useAppSelector(selectCanZoomAppWide);
	const runCommand = useRunCommand();

	// Hidden where it can never apply, unlike a page that just has its own zoom.
	if (isMobile()) return null;
	const disabled = !canZoomAppWide;
	const current = zoom ?? 100;

	return (
		<SettingRow
			icon={<MagnifyingGlassIcon size={ICON_SIZE} />}
			label="Zoom"
			tooltip={disabled ? "This page has its own zoom." : undefined}
			disabled={disabled}>
			<ActionIcon.Group>
				<IconButton
					label="Zoom out"
					shortcut={ZOOM_OUT_SHORTCUT}
					disabled={disabled || current <= ZOOM_MIN}
					onClick={() => runCommand("zoom-out")}>
					<MinusIcon size={16} />
				</IconButton>
				<IconButton
					label="Reset zoom"
					shortcut={RESET_ZOOM_SHORTCUT}
					disabled={disabled || current === 100}
					onClick={() => runCommand("reset-zoom")}
					wide>
					<Box component="span" fz="xs">
						{current}%
					</Box>
				</IconButton>
				<IconButton
					label="Zoom in"
					shortcut={ZOOM_IN_SHORTCUT}
					disabled={disabled || current >= ZOOM_MAX}
					onClick={() => runCommand("zoom-in")}>
					<PlusIcon size={16} />
				</IconButton>
			</ActionIcon.Group>
		</SettingRow>
	);
}

function LineWidthRow() {
	const lineWidth = useAppSelector(
		state => selectSettings(state)?.lineWidth ?? "Medium",
	);
	const smallScreen = useIsSmallScreen();
	const dispatch = useAppDispatch();

	// Every width fills a small screen, so the choice would change nothing there.
	if (smallScreen) return null;

	return (
		<SettingRow
			icon={<TextAlignLeftIcon size={ICON_SIZE} />}
			label="Line width">
			<SegmentedControl
				size={SIZES.choice}
				aria-label="Line width"
				value={lineWidth}
				onChange={value =>
					void dispatch(
						saveSettings(
							buildUpdateSettingsRequest({
								lineWidth: value as LineWidth,
							}),
						),
					)
				}
				data={LINE_WIDTHS.map(({ value, tooltip, Icon }) => ({
					value,
					label: (
						<AppTooltip label={tooltip}>
							<Center>
								<Icon size={16} />
								<VisuallyHidden>{value}</VisuallyHidden>
							</Center>
						</AppTooltip>
					),
				}))}
			/>
		</SettingRow>
	);
}

function KeyboardRow() {
	const suppressed = useAppSelector(selectIsVirtualKeyboardSuppressed);
	// The setting only applies with touch, so it's hidden on a device without a touch screen.
	const coarsePointer = useIsCoarsePointer();
	const touchScreen = useHasTouchScreen();
	const runCommand = useRunCommand();

	if (!coarsePointer && !touchScreen) return null;
	// Turning it back on stays possible without touch (a tablet in a keyboard case), as it outlives a restart.
	const disabled = !coarsePointer && !suppressed;

	return (
		<SettingRow
			icon={<KeyboardIcon size={ICON_SIZE} />}
			label="On-screen keyboard"
			tooltip={disabled ? "Only used with a touch screen." : undefined}
			disabled={disabled}>
			<Switch
				size={SIZES.switch}
				aria-label="On-screen keyboard"
				disabled={disabled}
				// Mantine's disabled track is the popover's own shade in dark mode, so it would vanish.
				style={{
					"--switch-disabled-color":
						"var(--mantine-color-default-border)",
				}}
				checked={!suppressed}
				onChange={() =>
					runCommand(
						suppressed
							? "enable-virtual-keyboard"
							: "disable-virtual-keyboard",
					)
				}
			/>
		</SettingRow>
	);
}

function PanelFooter({ onClose }: QuickSettingsPanelProps) {
	const runCommand = useRunCommand();

	return (
		<SimpleGrid cols={2} spacing="xs">
			<AppTooltip
				label="Search every command"
				shortcut={SPOTLIGHT_SHORTCUT}>
				<Button
					variant="default"
					size={SIZES.button}
					fullWidth
					leftSection={<CommandIcon size={16} />}
					onClick={() => {
						onClose();
						spotlight.open();
					}}>
					Commands
				</Button>
			</AppTooltip>
			<AppTooltip label="All settings" shortcut={OPEN_SETTINGS_SHORTCUT}>
				<Button
					variant="default"
					size={SIZES.button}
					fullWidth
					leftSection={<GearIcon size={16} />}
					onClick={() => {
						onClose();
						runCommand("open-settings");
					}}>
					Settings
				</Button>
			</AppTooltip>
		</SimpleGrid>
	);
}
