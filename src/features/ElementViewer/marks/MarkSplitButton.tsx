import { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { Button, ButtonProps, Center } from "@mantine/core";
import { CommandId, commandsById } from "../../../commands/commands";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { GoToIcon, MarkIcon } from "../../../config/icons";
import { MarkSlot } from "../../../types/elements/learningAssetMark";
import {
	goToMarkLabel,
	MARK_COLORS,
	markButtonVars,
	setMarkLabel,
} from "./markLogic";

/** Makes a half behave like a `Menu.Item`: focus stays put on click, and arrow keys move between items. */
export interface MarkMenuItemBehavior {
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

interface MarkSplitButtonProps {
	slot: MarkSlot;
	isSet: boolean;
	/** How far through the learning asset the mark sits, for its labels; `null` when unknown. */
	progress: number | null;
	size: ButtonProps["size"];
	onRun: (command: CommandId) => void;
	disabled?: boolean;
	/** Fills its container, e.g. a grid cell. */
	fill?: boolean;
	/** Set inside a menu, so its halves are reached with the menu's arrow keys. */
	menuItem?: MarkMenuItemBehavior;
}

interface MarkHalfProps extends Pick<
	MarkSplitButtonProps,
	"slot" | "size" | "onRun" | "disabled" | "menuItem"
> {
	/** Labels the half; `null` for the second half of an unset mark, which repeats the first and is skipped by keyboard and screen readers. */
	label: string | null;
	command: CommandId;
	children: ReactNode;
	rightSection?: ReactNode;
	variant: string;
	style?: CSSProperties;
	/** Shortcut shown in the half's own tooltip; an unset mark's halves share one tooltip instead. */
	shortcut?: string;
	withTooltip?: boolean;
	/** The pill's rounded end, which needs more padding than the seam, as its curve eats into it. */
	roundEnd: "start" | "end";
}

function MarkHalf({
	slot,
	size,
	onRun,
	disabled,
	menuItem,
	label,
	command,
	children,
	rightSection,
	variant,
	style,
	shortcut,
	withTooltip = false,
	roundEnd,
}: MarkHalfProps) {
	const button = (
		<Button
			size={size}
			radius="xl"
			// The theme keeps a disabled `default` button outlined, so the split shape stays.
			variant={disabled ? "default" : variant}
			color={MARK_COLORS[slot]}
			disabled={disabled}
			vars={() =>
				disabled
					? { root: {} }
					: { root: markButtonVars(slot, variant === "filled") }
			}
			pl={roundEnd === "start" ? "sm" : undefined}
			pr={roundEnd === "end" ? "sm" : undefined}
			rightSection={rightSection}
			// Half of Mantine's section gap, so the number and its arrow read as one label.
			styles={{
				section: {
					marginInlineStart: "calc(var(--mantine-spacing-xs) / 2)",
				},
			}}
			aria-label={label ?? undefined}
			aria-hidden={label === null ? true : undefined}
			data-menu-item={menuItem && label !== null ? true : undefined}
			tabIndex={menuItem || label === null ? -1 : undefined}
			style={style}
			onMouseDown={menuItem ? event => event.preventDefault() : undefined}
			onKeyDown={menuItem?.onKeyDown}
			onClick={() => onRun(command)}>
			{children}
		</Button>
	);
	return withTooltip && label !== null ? (
		<AppTooltip label={label} shortcut={shortcut}>
			{button}
		</AppTooltip>
	) : (
		button
	);
}

/**
 * A set mark splits into going to it and moving it. An unset one keeps the same two halves, so it's as wide,
 * but both set it under one tooltip.
 */
export default function MarkSplitButton({
	slot,
	isSet,
	progress,
	fill = false,
	...half
}: MarkSplitButtonProps) {
	const color = MARK_COLORS[slot];
	const outline = `1px solid var(--mantine-color-${half.disabled ? "default-border" : `${color}-outline`})`;
	const setLabel = setMarkLabel(slot, isSet, progress);
	const setShortcut = commandsById[`set-mark-${slot}`].shortcut;
	const setCommand: CommandId = `set-mark-${slot}`;
	const arrow = (
		<GoToIcon
			size="1em"
			weight="bold"
			style={{ fontSize: "var(--mantine-font-size-sm)" }}
		/>
	);
	// The number's half takes the room a filling button gains, so the flag's half stays its own width.
	const groupStyle = fill ? { width: "100%" } : undefined;
	const growStyle = fill ? { flex: 1 } : {};

	if (isSet) {
		return (
			<Button.Group aria-label={`Mark ${slot}`} style={groupStyle}>
				<MarkHalf
					{...half}
					slot={slot}
					label={goToMarkLabel(slot, true, progress)}
					shortcut={commandsById[`go-to-mark-${slot}`].shortcut}
					withTooltip
					command={`go-to-mark-${slot}`}
					variant="filled"
					roundEnd="start"
					rightSection={arrow}
					// A full-width seam, matching the divider an unset mark draws there; disabled, it keeps its outline.
					style={{
						...growStyle,
						...(half.disabled && { border: outline }),
						borderInlineEndWidth: 1,
					}}>
					{slot}
				</MarkHalf>
				<MarkHalf
					{...half}
					slot={slot}
					label={setLabel}
					shortcut={setShortcut}
					withTooltip
					command={setCommand}
					variant="light"
					roundEnd="end"
					style={{ border: outline, borderInlineStart: 0 }}>
					<MarkIcon weight="fill" />
				</MarkHalf>
			</Button.Group>
		);
	}

	return (
		// Says what setting it does, next to the heading's summary.
		<AppTooltip
			label={`${setLabel}, to jump back to later`}
			shortcut={setShortcut}
			disabled={half.disabled}>
			<Button.Group aria-label={`Mark ${slot}`} style={groupStyle}>
				<MarkHalf
					{...half}
					slot={slot}
					label={setLabel}
					command={setCommand}
					variant="light"
					roundEnd="start"
					// Holds the room a set mark's go-to arrow takes.
					rightSection={
						<span style={{ visibility: "hidden", display: "flex" }}>
							{arrow}
						</span>
					}
					style={{
						...growStyle,
						border: outline,
						borderInlineEnd: 0,
					}}>
					{/* Sizes the half like a set mark's; the visible number is centered over it. */}
					<span style={{ visibility: "hidden" }}>{slot}</span>
					<Center pos="absolute" inset={0}>
						{slot}
					</Center>
				</MarkHalf>
				<MarkHalf
					{...half}
					slot={slot}
					label={null}
					command={setCommand}
					variant="light"
					roundEnd="end"
					style={{ border: outline }}>
					<MarkIcon />
				</MarkHalf>
			</Button.Group>
		</AppTooltip>
	);
}
