import {
	ComponentPropsWithoutRef,
	ComponentType,
	forwardRef,
	ReactNode,
} from "react";
import {
	ActionIcon,
	Box,
	Button,
	Divider,
	Group,
	MantineColor,
	Paper,
	PaperProps,
	Text,
} from "@mantine/core";
import AppTooltip from "../AppTooltip/AppTooltip";
import {
	COMPACT_SPACING,
	FLOATING_MENU_ATTRIBUTE,
	FLOATING_MENU_AVAILABLE_HEIGHT_VAR,
	SELECTION_MENU_WIDTH,
	isFloatingMenuBarDivider,
	isFloatingMenuBarSection,
} from "./floatingMenuBarItems";

export interface FloatingMenuBarButton {
	divider?: false;
	name: string;
	title: string;
	label?: ReactNode;
	showLabel?: boolean;
	color?: MantineColor;
	Icon: React.ComponentType<{ size?: number }>;
	shortcut?: string;
	isActive?: boolean;
	isVisible?: boolean;
	/** Set when it doesn't apply right now: shown greyed out in its place, with this as its tooltip. */
	disabledReason?: string;
	/** In the `rows` layout: 1 for the main actions, labelled beside their icon; 2 for the rest, labelled below. */
	row?: MenuRow;
	onClick?: () => void;
}

export interface FloatingMenuBarDivider {
	divider: true;
	name: string;
	row?: MenuRow;
}

/** Free content beside the rows, as wide as the menu (the collected pieces). */
export interface FloatingMenuBarSection {
	section: true;
	name: string;
	/** Told whether the menu sits above its selection, where it comes before the rows. */
	Content: ComponentType<{ above: boolean }>;
}

type MenuRow = 1 | 2;

export type FloatingMenuBarItem =
	FloatingMenuBarButton | FloatingMenuBarDivider | FloatingMenuBarSection;

type RowItem = FloatingMenuBarButton | FloatingMenuBarDivider;

// Only keeps a divider with a visible button on both sides, so it never dangles at an end or beside another.
function visibleRowItems(items: RowItem[]): RowItem[] {
	const candidates = items.filter(
		item => isFloatingMenuBarDivider(item) || item.isVisible !== false,
	);
	return candidates.filter((item, index) => {
		if (!isFloatingMenuBarDivider(item)) return true;
		const prev = candidates[index - 1];
		const next = candidates[index + 1];
		return (
			!!prev &&
			!!next &&
			!isFloatingMenuBarDivider(prev) &&
			!isFloatingMenuBarDivider(next)
		);
	});
}

const preventFocusSteal = (e: React.MouseEvent) => e.preventDefault();

/** Greys a button out in place, keeping its tooltip (which `disabled` would block), or runs it. */
function disabledProps(item: FloatingMenuBarButton) {
	return item.disabledReason
		? { "data-disabled": true, "aria-disabled": true }
		: { onClick: item.onClick };
}

type Props = PaperProps &
	Omit<ComponentPropsWithoutRef<"div">, keyof PaperProps> & {
		items: FloatingMenuBarItem[];
		/** `bar` (default): one row of buttons. `rows`: a selection menu's main and other actions on two rows, then its sections. */
		layout?: "bar" | "rows";
		/** Whether it sits above its selection: its sections then go first, so as they grow the buttons stay put. */
		above?: boolean;
	};

/**
 * The buttons of a floating menu (dangling dividers collapsed); the caller positions it through
 * `style`, `className` or other `Paper` props.
 */
const FloatingMenuBar = forwardRef<HTMLDivElement, Props>(
	({ items, layout = "bar", above = false, style, ...paperProps }, ref) => {
		const rowItems = items.filter(
			(item): item is RowItem => !isFloatingMenuBarSection(item),
		);
		if (layout === "rows") {
			const sections = items.filter(isFloatingMenuBarSection);
			const main = visibleRowItems(
				rowItems.filter(item => (item.row ?? 1) === 1),
			);
			const other = visibleRowItems(
				rowItems.filter(item => item.row === 2),
			);
			return (
				<Paper
					ref={ref}
					{...{ [FLOATING_MENU_ATTRIBUTE]: true }}
					withBorder
					shadow="lg"
					w={SELECTION_MENU_WIDTH}
					style={{
						overflow: "hidden",
						// Only the sections shrink, so a tall list scrolls rather than the menu leaving the view.
						display: "flex",
						flexDirection: "column",
						maxHeight: `var(${FLOATING_MENU_AVAILABLE_HEIGHT_VAR}, none)`,
						...style,
					}}
					{...paperProps}>
					{main.length > 0 && (
						<Group
							gap={COMPACT_SPACING}
							p={COMPACT_SPACING}
							wrap="nowrap"
							style={{ flexShrink: 0 }}>
							{main.map(item =>
								isFloatingMenuBarDivider(item) ? (
									<Divider
										key={item.name}
										orientation="vertical"
									/>
								) : (
									<MainButton key={item.name} item={item} />
								),
							)}
						</Group>
					)}
					{other.length > 0 && (
						<Group
							gap={COMPACT_SPACING}
							p={COMPACT_SPACING}
							wrap="nowrap"
							style={{
								flexShrink: 0,
								borderTop:
									main.length > 0
										? "1px solid var(--mantine-color-default-border)"
										: undefined,
							}}>
							{other.map(item =>
								isFloatingMenuBarDivider(item) ? (
									<Divider
										key={item.name}
										mx={COMPACT_SPACING}
										my="xs"
										orientation="vertical"
									/>
								) : (
									<OtherButton key={item.name} item={item} />
								),
							)}
						</Group>
					)}
					{sections.map(section => (
						<Box
							key={section.name}
							style={{
								display: "flex",
								flexDirection: "column",
								minHeight: 0,
								order: above ? -1 : undefined,
							}}>
							<section.Content above={above} />
						</Box>
					))}
				</Paper>
			);
		}
		const visibleItems = visibleRowItems(rowItems);

		return (
			<Paper
				ref={ref}
				withBorder
				shadow="md"
				p={COMPACT_SPACING}
				style={style}
				{...paperProps}>
				<Group gap={COMPACT_SPACING} wrap="nowrap">
					{visibleItems.map(item =>
						isFloatingMenuBarDivider(item) ? (
							<Divider
								key={item.name}
								mx={COMPACT_SPACING}
								orientation="vertical"
							/>
						) : item.showLabel ? (
							<AppTooltip
								key={item.name}
								label={item.disabledReason ?? item.title}
								shortcut={
									item.disabledReason
										? undefined
										: item.shortcut
								}>
								<Button
									variant={
										item.isActive ? "filled" : "subtle"
									}
									color={item.color}
									size="sm"
									px="xs"
									leftSection={<item.Icon size={22} />}
									aria-label={item.title}
									onMouseDown={(e: React.MouseEvent) =>
										e.preventDefault()
									}
									{...disabledProps(item)}>
									{item.label ?? item.title}
								</Button>
							</AppTooltip>
						) : (
							<AppTooltip
								key={item.name}
								label={item.disabledReason ?? item.title}
								shortcut={
									item.disabledReason
										? undefined
										: item.shortcut
								}>
								<ActionIcon
									variant={
										item.isActive ? "filled" : "subtle"
									}
									color={item.color}
									size="lg"
									aria-label={item.title}
									onMouseDown={(e: React.MouseEvent) =>
										e.preventDefault()
									}
									{...disabledProps(item)}>
									<item.Icon size={22} />
								</ActionIcon>
							</AppTooltip>
						),
					)}
				</Group>
			</Paper>
		);
	},
);

FloatingMenuBar.displayName = "FloatingMenuBar";

/** A main action: wide and labelled beside its icon when `showLabel`, else an icon; filled when active. */
function MainButton({ item }: { item: FloatingMenuBarButton }) {
	if (!item.showLabel)
		return (
			<AppTooltip
				label={item.disabledReason ?? item.title}
				shortcut={item.disabledReason ? undefined : item.shortcut}>
				<ActionIcon
					variant={item.isActive ? "filled" : "subtle"}
					color={item.color}
					size="lg"
					aria-label={item.title}
					onMouseDown={preventFocusSteal}
					{...disabledProps(item)}>
					<item.Icon size={18} />
				</ActionIcon>
			</AppTooltip>
		);
	return (
		<AppTooltip
			label={item.disabledReason ?? item.title}
			shortcut={item.disabledReason ? undefined : item.shortcut}>
			<Button
				variant={item.isActive ? "filled" : "subtle"}
				color={item.color}
				size="sm"
				px="xs"
				fw={500}
				style={{ flex: 1, minWidth: 0 }}
				leftSection={<item.Icon size={18} />}
				aria-label={item.title}
				onMouseDown={preventFocusSteal}
				{...disabledProps(item)}>
				{item.label ?? item.title}
			</Button>
		</AppTooltip>
	);
}

/** One of the other actions: small, labelled below its icon. */
function OtherButton({ item }: { item: FloatingMenuBarButton }) {
	return (
		<AppTooltip
			label={item.disabledReason ?? item.title}
			shortcut={item.disabledReason ? undefined : item.shortcut}>
			<Button
				variant="subtle"
				color={item.color}
				h="auto"
				py={COMPACT_SPACING}
				px={COMPACT_SPACING}
				// An equal share of the row, so the buttons match and span the menu, but never narrower than its label.
				style={{ flex: "1 1 0", minWidth: "max-content" }}
				styles={{
					label: {
						flexDirection: "column",
						justifyContent: "center",
						gap: COMPACT_SPACING,
					},
				}}
				aria-label={item.title}
				onMouseDown={preventFocusSteal}
				{...disabledProps(item)}>
				<item.Icon size={18} />
				<Text component="span" size="xs" fw={500} lh={1}>
					{item.label ?? item.title}
				</Text>
			</Button>
		</AppTooltip>
	);
}

export default FloatingMenuBar;
