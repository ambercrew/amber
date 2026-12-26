import { ActionIcon } from "@mantine/core";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { SidebarIcon } from "../../../config/icons";
import {
	TOGGLE_LEFT_SIDEBAR_SHORTCUT,
	TOGGLE_RIGHT_SIDEBAR_SHORTCUT,
} from "../../../config/shortcuts";
import { headerSizes } from "../../../utils/headerSizes";

const SHORTCUTS = {
	left: TOGGLE_LEFT_SIDEBAR_SHORTCUT,
	right: TOGGLE_RIGHT_SIDEBAR_SHORTCUT,
};

interface SidebarToggleProps {
	side: "left" | "right";
	/** Whether its sidebar is open over the page, where only this button shows how to close it. */
	coversPage: boolean;
	onToggle: () => void;
}

export default function SidebarToggle({
	side,
	coversPage,
	onToggle,
}: SidebarToggleProps) {
	const sizes = headerSizes();
	const label = `${coversPage ? "Close" : "Toggle"} ${side} sidebar`;

	return (
		<AppTooltip label={label} shortcut={SHORTCUTS[side]}>
			<ActionIcon
				variant={coversPage ? "light" : "subtle"}
				color="gray"
				c="dimmed"
				size={sizes.button}
				aria-label={label}
				style={{ flexShrink: 0 }}
				onClick={onToggle}>
				<SidebarIcon size={sizes.icon} mirrored={side === "right"} />
			</ActionIcon>
		</AppTooltip>
	);
}
