import { Modal, ModalProps } from "@mantine/core";
import { useIsSmallScreen } from "../../hooks/useIsSmallScreen";
import useBackButtonPress from "../../hooks/useBackButtonPress";
import { useEscapeToClose } from "../../hooks/useEscapeToClose";
import { BackButtonPriority } from "../../managers/backButtonManager";
import {
	offsetClearOfSafeArea,
	safeAreaVerticalStyle,
} from "../../utils/safeArea";

/** `styles` is owned by this component, which uses it for the safe area. */
export type AppModalProps = Omit<ModalProps, "styles"> & {
	/** Go full screen once the viewport is too small for a dialog. */
	fullScreenOnSmallScreen?: boolean;
	/** Always as tall as the window allows, for content that scrolls itself; it needs `flex={1}` to reach the bottom. */
	fullHeight?: boolean;
};

/**
 * Mantine's `Modal`, centered and, while full screen, padded clear of the title bar or the mobile
 * status and gesture bars and closed by Android's back button.
 */
function AppModal({
	fullScreen = false,
	fullScreenOnSmallScreen = false,
	fullHeight = false,
	centered = true,
	yOffset = offsetClearOfSafeArea("5dvh"),
	closeButtonProps,
	closeOnEscape = true,
	opened,
	onClose,
	...others
}: AppModalProps) {
	const isSmallScreen = useIsSmallScreen();
	const isFullScreen =
		fullScreen || (fullScreenOnSmallScreen && isSmallScreen);

	// An open modal takes the back button so it dismisses the modal rather than
	// navigating. Modals that refuse escape refuse back too.
	const isTopmost = useBackButtonPress(
		onClose,
		opened && closeOnEscape,
		BackButtonPriority.Medium,
	);
	useEscapeToClose(onClose, opened && closeOnEscape, isTopmost);

	return (
		<Modal
			opened={opened}
			onClose={onClose}
			fullScreen={isFullScreen}
			centered={centered}
			yOffset={yOffset}
			// Handled by `useEscapeToClose`, which only closes the topmost overlay.
			closeOnEscape={false}
			closeButtonProps={{ "aria-label": "Close", ...closeButtonProps }}
			styles={
				isFullScreen || fullHeight
					? {
							// A column as tall as the screen, so a body using `flex`/`mt="auto"` reaches the bottom; only the body
							// scrolls, so the padding and header never pass under the status bar or title bar.
							content: {
								...(isFullScreen
									? safeAreaVerticalStyle()
									: {
											height: "calc(100dvh - var(--modal-y-offset) * 2)",
										}),
								display: "flex",
								flexDirection: "column",
								overflow: "hidden",
							},
							body: {
								flex: 1,
								display: "flex",
								flexDirection: "column",
								minHeight: 0,
								overflowY: "auto",
							},
						}
					: undefined
			}
			{...others}
		/>
	);
}

export default AppModal;
