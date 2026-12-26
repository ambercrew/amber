import { ActionIcon, Group } from "@mantine/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
	CloseWindowIcon,
	MaximizeWindowIcon,
	MinimizeWindowIcon,
	RestoreWindowIcon,
} from "../../config/icons";
import AppTooltip from "../AppTooltip/AppTooltip";

const BUTTON_WIDTH = "2.25rem";
const ICON_SIZE = 14;

/** Minimize, maximize and close, for the platforms whose own title bar is hidden. */
export default function WindowControls({ maximized }: { maximized: boolean }) {
	const appWindow = getCurrentWindow();
	const controls = [
		{
			label: "Minimize",
			Icon: MinimizeWindowIcon,
			onClick: () => appWindow.minimize(),
		},
		{
			label: maximized ? "Restore" : "Maximize",
			Icon: maximized ? RestoreWindowIcon : MaximizeWindowIcon,
			onClick: () => appWindow.toggleMaximize(),
		},
		{
			label: "Close",
			Icon: CloseWindowIcon,
			onClick: () => appWindow.close(),
		},
	];

	return (
		<Group h="100%" gap={0} wrap="nowrap" style={{ flexShrink: 0 }}>
			{controls.map(({ label, Icon, onClick }) => (
				<AppTooltip key={label} label={label}>
					<ActionIcon
						variant="subtle"
						color="gray"
						c="dimmed"
						radius={0}
						w={BUTTON_WIDTH}
						h="100%"
						aria-label={label}
						// Left out of the tab order, as a system title bar's buttons are.
						tabIndex={-1}
						onClick={() => void onClick()}>
						<Icon size={ICON_SIZE} />
					</ActionIcon>
				</AppTooltip>
			))}
		</Group>
	);
}
