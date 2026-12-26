import { ReactNode, useState } from "react";
import {
	ActionIcon,
	Box,
	Button,
	Center,
	Divider,
	Group,
	MantineSize,
	Popover,
	SegmentedControl,
	SimpleGrid,
	Stack,
	Switch,
	Text,
	VisuallyHidden,
} from "@mantine/core";
import { spotlight } from "@mantine/spotlight";
import type { Icon } from "@phosphor-icons/react";
import {
	ClearReadPointIcon,
	CommandsIcon,
	DecreaseIcon,
	GoToIcon,
	IncreaseIcon,
	LineWidthIcon,
	MarkIcon,
	MediumLinesIcon,
	NarrowLinesIcon,
	OnScreenKeyboardIcon,
	QuickSettingsIcon,
	ReadPointIcon,
	SettingsIcon,
	WideLinesIcon,
	ZoomIcon,
} from "../../../config/icons";
import MarkSplitButton from "../../ElementViewer/marks/MarkSplitButton";
import { MARKS_DESCRIPTION } from "../../ElementViewer/marks/markLogic";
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
import { headerSizes } from "../../../utils/headerSizes";
import { isMobile } from "../../../utils/tauriUtils";
import { ZOOM_MAX, ZOOM_MIN } from "../../../utils/zoom";

const LABEL = "Quick settings";
// Phosphor sizes icons in `em`, so each takes the Mantine font size its kind is given.
const iconSize = (size: MantineSize) => ({
	size: "1em",
	style: { fontSize: `var(--mantine-font-size-${size})` },
});
const ICONS = { row: iconSize("lg"), button: iconSize("md") } as const;
// The line height of a row's `sm` label.
const LABEL_LINE_HEIGHT =
	"calc(var(--mantine-font-size-sm) * var(--mantine-line-height-sm))";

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
		description: "Moves with your extracts, clozes and collected pieces.",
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
	{
		id: "clear-read-point",
		label: "Clear the read point",
		Icon: ClearReadPointIcon,
	},
] as const;

const LINE_WIDTHS: { value: LineWidth; tooltip: string; Icon: Icon }[] = [
	{
		value: "Narrow",
		tooltip: "Narrow lines, easiest to read",
		Icon: NarrowLinesIcon,
	},
	{ value: "Medium", tooltip: "Medium lines", Icon: MediumLinesIcon },
	{
		value: "Wide",
		tooltip: "Wide lines, fitting the most on screen",
		Icon: WideLinesIcon,
	},
];

/** One size per kind of control, the same on every device, each as tall as an `input-xs` field but the marks, so every row lines up. */
const SIZES = {
	icon: "input-xs",
	// Its root's padding makes `sm` as tall as the rest around a `md` icon.
	choice: "sm",
	switch: "md",
	button: "xs",
	// As in the right-click menu; `compact` keeps three marks' halves within the card's width.
	mark: "compact-sm",
} as const;

/** The header's quick settings: what a reader changes or does often, and the way to every command and setting. */
export default function QuickSettings() {
	const sizes = headerSizes();
	const [opened, setOpened] = useState(false);
	// Closes as the phone's header scrolls away, so the card doesn't float over the text without its button.
	const headerPinned = useAppSelector(selectIsHeaderPinned);
	const [wasHeaderPinned, setWasHeaderPinned] = useState(headerPinned);
	if (headerPinned !== wasHeaderPinned) {
		setWasHeaderPinned(headerPinned);
		if (!headerPinned && isMobile()) setOpened(false);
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
						color="gray"
						c="dimmed"
						size={sizes.button}
						aria-label={LABEL}
						onClick={() => setOpened(o => !o)}>
						<QuickSettingsIcon size={sizes.icon} />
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

/** The card's contents: how the page shows, then where you are in the text, then the ways out to commands and Settings. */
export function QuickSettingsPanel({ onClose }: QuickSettingsPanelProps) {
	// Only a learning asset publishes a read point source, so none means there's no read point or marks to show.
	const source = useAppSelector(selectReadPointSource);

	return (
		<Stack gap="sm">
			{/* First, so they keep their place whether or not a learning asset is open. */}
			<Stack gap="xs">
				<ZoomRow />
				<LineWidthRow />
				<KeyboardRow />
			</Stack>
			<Divider />
			{source && (
				<>
					<PositionsSection source={source} />
					<Divider />
				</>
			)}
			<PanelFooter onClose={onClose} />
		</Stack>
	);
}

interface SettingRowProps {
	icon: ReactNode;
	label: string;
	/** A dimmed line under the label, such as the read point's source. */
	description?: string;
	/** Explains the row, or why it's disabled, on hover or tap of its icon and label. */
	tooltip?: string;
	disabled?: boolean;
	children?: ReactNode;
}

function SettingRow({
	icon,
	label,
	description,
	tooltip,
	disabled = false,
	children,
}: SettingRowProps) {
	// Only the label gives way in a tight row; the icon and controls keep their size.
	const heading = (
		<Group gap="xs" wrap="nowrap" miw={0} align="flex-start">
			{/* As tall as the label's line, so the icon stays level with it above a description. */}
			<Box
				c={disabled ? "dimmed" : undefined}
				h={LABEL_LINE_HEIGHT}
				style={{
					flexShrink: 0,
					display: "flex",
					alignItems: "center",
				}}>
				{icon}
			</Box>
			<Stack gap={0} miw={0}>
				<Text size="sm" fw={500} c={disabled ? "dimmed" : undefined}>
					{label}
				</Text>
				{description && (
					<Text size="xs" c="dimmed" truncate>
						{description}
					</Text>
				)}
			</Stack>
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
	disabled?: boolean;
	onClick: () => void;
	/** As wide as its label, such as the zoom percentage, rather than square. */
	wide?: boolean;
	children: ReactNode;
}

/** An outlined icon button, which the theme keeps outlined while disabled (alone or in an `ActionIcon.Group`). */
function IconButton({
	label,
	shortcut,
	disabled = false,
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
				onClick={onClick}>
				{children}
			</ActionIcon>
		</AppTooltip>
	);
}

/** Where you are in the open learning asset: its read point, then its marks. */
function PositionsSection({ source }: { source: ReadPointSource }) {
	const marks = useAppSelector(selectOpenMarks);
	const runCommand = useRunCommand();

	return (
		<Stack gap="xs">
			<SettingRow
				icon={<ReadPointIcon {...ICONS.row} />}
				label="Read point"
				description={SOURCE_LABELS[source].status}
				tooltip={SOURCE_LABELS[source].description}>
				<ActionIcon.Group>
					{READ_POINT_ACTIONS.map(({ id, label, Icon }) => (
						<IconButton
							key={id}
							label={label}
							shortcut={commandsById[id].shortcut}
							onClick={() => runCommand(id)}>
							<Icon {...ICONS.button} />
						</IconButton>
					))}
				</ActionIcon.Group>
			</SettingRow>
			<SettingRow
				icon={<MarkIcon {...ICONS.row} />}
				label="Marks"
				description={MARKS_DESCRIPTION}
			/>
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
			icon={<ZoomIcon {...ICONS.row} />}
			label="Zoom"
			tooltip={disabled ? "This page has its own zoom." : undefined}
			disabled={disabled}>
			<ActionIcon.Group>
				<IconButton
					label="Zoom out"
					shortcut={ZOOM_OUT_SHORTCUT}
					disabled={disabled || current <= ZOOM_MIN}
					onClick={() => runCommand("zoom-out")}>
					<DecreaseIcon {...ICONS.button} />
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
					<IncreaseIcon {...ICONS.button} />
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
		<SettingRow icon={<LineWidthIcon {...ICONS.row} />} label="Line width">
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
								<Icon {...ICONS.button} />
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
			icon={<OnScreenKeyboardIcon {...ICONS.row} />}
			label="On-screen keyboard"
			tooltip={disabled ? "Only used with a touch screen." : undefined}
			disabled={disabled}>
			<Switch
				size={SIZES.switch}
				aria-label="On-screen keyboard"
				disabled={disabled}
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
					leftSection={<CommandsIcon {...ICONS.button} />}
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
					leftSection={<SettingsIcon {...ICONS.button} />}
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
