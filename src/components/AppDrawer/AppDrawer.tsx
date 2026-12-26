import { Drawer, DrawerProps } from "@mantine/core";
import useBackButtonPress from "../../hooks/useBackButtonPress";
import { useEscapeToClose } from "../../hooks/useEscapeToClose";
import { BackButtonPriority } from "../../managers/backButtonManager";
import {
	safeAreaBottomStyle,
	SAFE_AREA_TOP_STYLE,
	safeAreaVerticalStyle,
} from "../../utils/safeArea";

/** `styles` is owned by this component, which uses it for the safe area. */
export type AppDrawerProps = Omit<DrawerProps, "styles">;

/**
 * Mantine's `Drawer`, padded clear of the title bar or the mobile status and gesture bars and closed by Android's back
 * button, which closes it before the modal it may be opened from.
 */
function AppDrawer({
	closeButtonProps,
	closeOnEscape = true,
	position = "left",
	opened,
	onClose,
	...others
}: AppDrawerProps) {
	const isTopmost = useBackButtonPress(
		onClose,
		opened && closeOnEscape,
		BackButtonPriority.High,
	);
	useEscapeToClose(onClose, opened && closeOnEscape, isTopmost);

	// Only pad the edges that touch the screen's top and bottom.
	const safeArea =
		position === "top"
			? SAFE_AREA_TOP_STYLE
			: position === "bottom"
				? safeAreaBottomStyle()
				: safeAreaVerticalStyle();

	return (
		<Drawer
			opened={opened}
			onClose={onClose}
			position={position}
			// Handled by `useEscapeToClose`, which only closes the topmost overlay.
			closeOnEscape={false}
			closeButtonProps={{ "aria-label": "Close", ...closeButtonProps }}
			styles={{ content: safeArea }}
			{...others}
		/>
	);
}

export default AppDrawer;
