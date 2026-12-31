import { ReactNode } from "react";
import { rem, Tooltip, TooltipProps } from "@mantine/core";
import { useShortcutDisplay } from "../../commands/useShortcutDisplay";
import { useIsCoarsePointer } from "../../hooks/useIsCoarsePointer";

// About what browsers and desktop apps wait before a hover tooltip, so passing over a control doesn't flash one.
export const HOVER_OPEN_DELAY_MS = 500;

export interface AppTooltipProps extends Omit<
	TooltipProps,
	"label" | "events"
> {
	/** Tooltip content. Optional so a tooltip may show only its `shortcut`. */
	label?: ReactNode;

	/** Overrides for the events that open the tooltip; merged over the defaults. */
	events?: Partial<NonNullable<TooltipProps["events"]>>;

	/**
	 * Opens on tap too. Off by default so tapping a labeled control still acts; use it where the meaning
	 * is otherwise unreachable on touch (info icons, study session buttons).
	 */
	touch?: boolean;

	/**
	 * A raw `useHotkeys` shortcut (e.g. `"mod+K"`), appended to the label through `useShortcutDisplay`,
	 * so it's left out on touch.
	 */
	shortcut?: string;

	/** A second line below the label and its shortcut, wrapped when long. */
	description?: string;
}

const DESCRIBED_MAX_WIDTH = rem(300);

function labelWithShortcut(label: ReactNode, shortcut: string): ReactNode {
	const formatted = `(${shortcut})`;
	if (!label) return formatted;

	return (
		<>
			{label} {formatted}
		</>
	);
}

/**
 * Mantine's `Tooltip` plus a `shortcut` shown on pointer devices only; `touch` also opens it on tap.
 * Opens after a short hover delay, but at once on a tap, which is deliberate.
 */
function AppTooltip({
	label,
	shortcut,
	description,
	touch = false,
	events,
	target,
	children,
	...rest
}: AppTooltipProps) {
	const displayedShortcut = useShortcutDisplay()(shortcut);
	const coarsePointer = useIsCoarsePointer();
	const fullLabel = displayedShortcut
		? labelWithShortcut(label, displayedShortcut)
		: label;

	// A tooltip whose whole content is a shortcut has nothing left to say on
	// touch input, so it shouldn't open on tap at all.
	if (!fullLabel) return <>{children}</>;

	// With a `target`, Mantine can't tell a tap from a mouse, so hovering would open it on tap.
	const hover = touch || !target || !coarsePointer;

	return (
		<Tooltip
			target={target}
			label={
				description ? (
					<>
						<div>{fullLabel}</div>
						<div>{description}</div>
					</>
				) : (
					fullLabel
				)
			}
			multiline={!!description}
			maw={description ? DESCRIBED_MAX_WIDTH : undefined}
			events={{ hover, focus: false, touch, ...events }}
			openDelay={coarsePointer ? 0 : HOVER_OPEN_DELAY_MS}
			{...rest}>
			{children}
		</Tooltip>
	);
}

export default AppTooltip;
