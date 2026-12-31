import { ActionIcon, Group, Menu, Text } from "@mantine/core";
import type { IconProps } from "@phosphor-icons/react";
import { cloneElement, ReactElement, ReactNode } from "react";
import AppTooltip from "../AppTooltip/AppTooltip";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";

const ICON_SIZE = 18;
/** The empty space a button leaves beside its icon, taken back so the last icon lines up with the content below. */
const ICON_INSET = 5;

export interface PanelHeaderAction {
	icon: ReactElement<IconProps>;
	label: string;
	/** Shown in the tooltip, in `useHotkeys` notation. */
	shortcut?: string;
	onClick?: () => void;
	disabled?: boolean;
	/** Dropdown content (e.g. <Menu.Dropdown>...</Menu.Dropdown>). When set,
	 * the action opens a menu instead of calling onClick. */
	menu?: ReactNode;
}

interface PanelHeaderProps {
	title: string;
	actions?: PanelHeaderAction[];
}

function PanelHeader({ title, actions = [] }: PanelHeaderProps) {
	return (
		<Group justify="space-between" align="center">
			<Text size="sm" fw={600} c="dimmed">
				{title}
			</Text>
			<Group gap={COMPACT_SPACING} mr={-ICON_INSET}>
				{actions.map(action => {
					const button = (
						<ActionIcon
							variant="subtle"
							color="gray"
							c={action.disabled ? undefined : "dimmed"}
							size="md"
							aria-label={action.label}
							disabled={action.disabled}
							onClick={action.onClick}>
							{cloneElement(action.icon, { size: ICON_SIZE })}
						</ActionIcon>
					);

					if (action.menu) {
						return (
							<Menu key={action.label} position="bottom-end">
								<AppTooltip label={action.label}>
									<Menu.Target>{button}</Menu.Target>
								</AppTooltip>
								{action.menu}
							</Menu>
						);
					}

					return (
						<AppTooltip
							key={action.label}
							label={action.label}
							shortcut={action.shortcut}>
							{button}
						</AppTooltip>
					);
				})}
			</Group>
		</Group>
	);
}

export default PanelHeader;
